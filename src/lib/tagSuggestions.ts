import type { Publication, Tag } from '@/types/database';
import { allWords, tfidfSimilarities, topicalWords } from '@/lib/tfidf';

/** Why a tag is suggested. The count is of the papers that carry it. */
export type TagSuggestionReason =
  | { kind: 'named' }
  | { kind: 'linked'; count: number }
  | { kind: 'similar'; count: number };

export interface TagSuggestion {
  tagId: string;
  /** 0 to 1. */
  score: number;
  /** The strongest evidence for it. */
  reason: TagSuggestionReason;
}

type PaperText = Pick<Publication, 'title' | 'abstract' | 'keywords'>;
type TaggedPaper = PaperText & Pick<Publication, 'id'>;

interface PaperWords {
  /** For comparing papers. Those of the title and keywords count double: they're chosen to say the topic. */
  topical: string[];
  /** All of them in order, as one string to look up whole names in. */
  text: string;
}

// Needed again for every paper it's compared with, so kept for as long as the object lives. Papers
// are replaced, not edited, when they change.
const paperWordsCache = new WeakMap<PaperText, PaperWords>();

function paperWords(paper: PaperText): PaperWords {
  const cached = paperWordsCache.get(paper);
  if (cached) return cached;
  // One at a time, so that a name isn't found across the end of one and the start of the next.
  const chosen = [paper.title ?? '', ...(paper.keywords ?? [])].map(allWords);
  const abstract = allWords(paper.abstract ?? '');
  const result = {
    topical: topicalWords([...chosen, ...chosen, abstract].flat()),
    text: [...chosen, abstract].map((part) => ` ${part.join(' ')} `).join('|'),
  };
  paperWordsCache.set(paper, result);
  return result;
}

/** A paper's topical words (title twice, keywords, abstract), cached per object: for TF-IDF elsewhere too. */
export const paperTopicalWords = (paper: Partial<PaperText>): string[] =>
  paperWords({ title: paper.title ?? '', abstract: paper.abstract ?? null, keywords: paper.keywords ?? null } as PaperText).topical;

/**
 * How alike a paper's topic is to each of the others', 0 to 1, in their order. The one place that
 * decides how papers are compared: suggestTags takes the scores as they come, so embeddings (#237)
 * can replace or join these without a change to it.
 */
export function topicSimilarities(paper: PaperText, others: PaperText[]): number[] {
  return tfidfSimilarities(paperWords(paper).topical, others.map((other) => paperWords(other).topical));
}

interface TagSuggestionInput {
  paper: PaperText;
  /** The papers to learn from: the vault's others. */
  others: TaggedPaper[];
  /** How alike the paper is to each of `others`, 0 to 1, in their order (topicSimilarities). */
  similarities: number[];
  /** Paper id to the ids of its tags. */
  tagIdsByPaper: Record<string, string[]>;
  /** Ids of the papers it's related to, in either direction. */
  linkedIds: ReadonlySet<string>;
  /** The tags it has, which aren't suggested again. */
  selectedTagIds: string[];
  /** The tags that may be suggested. */
  tags: Pick<Tag, 'id' | 'name'>[];
}

/** How many of the most alike papers have a say. */
const NEIGHBOURS = 5;
/** Papers less alike than this have none: some overlap is chance. */
const MIN_SIMILARITY = 0.05;
/** Suggestions weaker than this aren't worth showing. */
const MIN_SCORE = 0.25;
const MAX_SUGGESTIONS = 5;
/**
 * How far papers' votes can be trusted: those most alike, and those it's related to. With these, one
 * linked paper isn't enough to suggest a tag by itself, only to support other evidence.
 */
const TRUST = { linked: 0.5, similar: 0.8 } as const;

/**
 * Tags that papers like this one carry, among `voters`, each with a say of 0 to 1. A tag scores by
 * how much more common it is among them than in the vault: one that's everywhere, like must-read,
 * says nothing about the topic. A lone voter is half convincing: an undecided one votes along.
 */
function voteForTags(voters: { paper: TaggedPaper; say: number }[], { others, tagIdsByPaper }: TagSuggestionInput) {
  const strongest = Math.max(...voters.map(({ say }) => say));
  const total = voters.reduce((sum, { say }) => sum + say, strongest);
  const votes = new Map<string, { say: number; count: number }>();
  for (const { paper, say } of voters) {
    for (const tagId of tagIdsByPaper[paper.id] ?? []) {
      const vote = votes.get(tagId) ?? { say: 0, count: 0 };
      votes.set(tagId, { say: vote.say + say, count: vote.count + 1 });
    }
  }
  return [...votes].map(([tagId, { say, count }]) => {
    const usual = others.filter((other) => tagIdsByPaper[other.id]?.includes(tagId)).length / others.length;
    const share = say / total;
    return { tagId, count, score: usual >= 1 ? 0 : Math.max(0, (share - usual) / (1 - usual)) };
  });
}

/**
 * The tags named in the paper's text, each with how far to trust that: how often the vault's papers
 * naming the tag also carry it. "language" may be in every abstract of a vault, "quantization" only
 * in the papers about it. Starts at two in three, for a tag there's nothing to learn from yet.
 */
function namedTags({ paper, others, tagIdsByPaper, tags }: TagSuggestionInput): { tagId: string; trust: number }[] {
  const { text } = paperWords(paper);
  // An untagged paper doesn't say that its tags don't fit, only that no one has tagged it.
  const tagged = others.filter((other) => tagIdsByPaper[other.id]?.length).map((other) => ({ id: other.id, text: paperWords(other).text }));
  return tags.flatMap(({ id, name }) => {
    const nameWords = allWords(name);
    const wanted = ` ${nameWords.join(' ')} `;
    // A tag like "new" or "methods" would be named everywhere.
    if (topicalWords(nameWords).length === 0 || !text.includes(wanted)) return [];
    const naming = tagged.filter((other) => other.text.includes(wanted));
    const carrying = naming.filter((other) => tagIdsByPaper[other.id].includes(id));
    return [{ tagId: id, trust: (carrying.length + 2) / (naming.length + 3) }];
  });
}

/**
 * The vault's own tags that fit a paper, best first, each with its reason. Evidence adds up: a tag
 * that is named in the text and on similar papers beats one with either. Pure: it fetches nothing.
 */
export function suggestTags(input: TagSuggestionInput): TagSuggestion[] {
  const { others, similarities, tagIdsByPaper, linkedIds, selectedTagIds, tags } = input;
  const evidence = new Map<string, { trust: number; reason: TagSuggestionReason }[]>();
  const add = (tagId: string, trust: number, reason: TagSuggestionReason) => {
    if (trust > 0) evidence.set(tagId, [...(evidence.get(tagId) ?? []), { trust, reason }]);
  };

  for (const { tagId, trust } of namedTags(input)) add(tagId, trust, { kind: 'named' });

  const similar = others
    .map((other, i) => ({ paper: other, say: similarities[i] }))
    // Only tagged papers can teach anything.
    .filter(({ paper: other, say }) => say >= MIN_SIMILARITY && tagIdsByPaper[other.id]?.length)
    .sort((a, b) => b.say - a.say)
    .slice(0, NEIGHBOURS);
  for (const { tagId, count, score } of voteForTags(similar, input)) add(tagId, TRUST.similar * score, { kind: 'similar', count });

  // One vote each: a linked paper that is also among the most alike has voted already.
  const voted = new Set(similar.map(({ paper: other }) => other.id));
  const linked = others.filter(({ id }) => linkedIds.has(id) && !voted.has(id)).map((other) => ({ paper: other, say: 1 }));
  for (const { tagId, count, score } of voteForTags(linked, input)) add(tagId, TRUST.linked * score, { kind: 'linked', count });

  const already = new Set(selectedTagIds);
  const allowed = new Set(tags.map((tag) => tag.id));
  return [...evidence]
    .filter(([tagId]) => allowed.has(tagId) && !already.has(tagId))
    .map(([tagId, found]) => ({
      tagId,
      score: 1 - found.reduce((doubt, { trust }) => doubt * (1 - trust), 1),
      reason: found.reduce((best, next) => (next.trust > best.trust ? next : best)).reason,
    }))
    .filter(({ score }) => score >= MIN_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_SUGGESTIONS);
}
