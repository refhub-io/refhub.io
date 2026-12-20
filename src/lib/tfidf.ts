import { normalizeBiblioString } from '@/lib/dupeDetection';

/**
 * How alike texts are by the words they share, where a word counts for more the rarer it is among
 * them (TF-IDF, compared by cosine). It knows nothing about papers: words in, scores out.
 */

/** Words that say nothing about a topic. Rarity alone doesn't catch them in a handful of texts. */
const STOPWORDS = new Set(`about above across after also although among and any approach are based because been before being
between both but can could does during each either for from further had has have here how however into introduce its itself
many may method more most much new not novel off one only other our out over own paper present propose proposed provide result
same show shown should since some such than that the their them then there these they this those through thus two under until
upon use used using very via was were what when where which while who whose why will with within without would yet you your
achieve demonstrate enable existing significantly well work`.split(/\s+/));

/** A light stem, so that "transformers" and "transformer" are one word. */
const stem = (word: string) => (word.length > 4 && word.endsWith('s') && !/(ss|us|is)$/.test(word) ? word.slice(0, -1) : word);

/** Every word of a text, normalized and stemmed. */
export const allWords = (text: string): string[] => normalizeBiblioString(text).split(' ').filter(Boolean).map(stem);

/** Those of allWords() that can say what a text is about: no stopwords, numbers or scraps. */
export const topicalWords = (all: string[]): string[] =>
  all.filter((word) => word.length > 2 && !/^\d+$/.test(word) && !STOPWORDS.has(word));

/**
 * How alike a text is to each of `others`, 0 to 1, in their order. Each is given as its topical words.
 * Rarity is judged over all of them.
 */
export function tfidfSimilarities(text: string[], others: string[][]): number[] {
  const counts = [text, ...others].map((document) => {
    const count = new Map<string, number>();
    for (const word of document) count.set(word, (count.get(word) ?? 0) + 1);
    return count;
  });

  const documentsWith = new Map<string, number>();
  for (const count of counts) for (const word of count.keys()) documentsWith.set(word, (documentsWith.get(word) ?? 0) + 1);

  const vectors = counts.map((count) => {
    const vector = new Map<string, number>();
    // The log damps repetition: ten mentions aren't ten times the evidence of one. The 1 + keeps a
    // word that all the texts share from counting for nothing: among a few, that may be the topic.
    for (const [word, n] of count) vector.set(word, (1 + Math.log(n)) * Math.log(1 + counts.length / documentsWith.get(word)!));
    return vector;
  });
  const lengths = vectors.map((vector) => Math.sqrt([...vector.values()].reduce((sum, weight) => sum + weight * weight, 0)));

  const [query, ...rest] = vectors;
  return rest.map((vector, i) => {
    const length = lengths[0] * lengths[i + 1];
    if (length === 0) return 0;
    let dot = 0;
    for (const [word, weight] of query) dot += weight * (vector.get(word) ?? 0);
    return dot / length;
  });
}
