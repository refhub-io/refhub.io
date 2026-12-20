import { describe, expect, it } from 'vitest';
import { suggestTags, topicSimilarities } from './tagSuggestions';

const paper = (id: string, title: string, abstract: string | null = null) => ({ id, title, abstract, keywords: null });
const others = [
  paper('a1', 'Sparse kernels for long sequences', 'A sparse kernel handles long sequences.'),
  paper('a2', 'Linear kernels over long sequences', 'Linear kernel cost over long sequences.'),
  paper('g1', 'Protein folding with neural nets', 'Folding proteins.'),
  paper('g2', 'Protein structure databases', 'A database of protein structure.'),
  paper('x1', 'Cooking rice'),
];
const tagIdsByPaper = { a1: ['long'], a2: ['long', 'must'], g1: ['bio', 'must'], g2: ['bio', 'must'], x1: [] };
const tags = [{ id: 'long', name: 'long-context' }, { id: 'bio', name: 'biology' }, { id: 'must', name: 'must-read' }, { id: 'protein', name: 'proteins' }];

const suggest = (title: string, extra: Partial<Parameters<typeof suggestTags>[0]> = {}) => {
  const candidate = { title, abstract: null, keywords: null };
  return suggestTags({
    paper: candidate, others, similarities: topicSimilarities(candidate, others), tagIdsByPaper, linkedIds: new Set(), selectedTagIds: [], tags, ...extra,
  });
};

describe('suggestTags', () => {
  it('suggests what similar papers carry, and says how many', () => {
    expect(suggest('A kernel for very long sequences')[0]).toMatchObject({ tagId: 'long', reason: { kind: 'similar', count: 2 } });
  });

  it('leaves out a tag that is as common everywhere', () => {
    expect(suggest('A kernel for very long sequences').map((s) => s.tagId)).not.toContain('must');
  });

  it('finds a tag by its name, singular or plural, before any paper carries it', () => {
    expect(suggest('Designing a protein from scratch').find((s) => s.tagId === 'protein')).toMatchObject({ reason: { kind: 'named' } });
  });

  it('wants the whole name, in order', () => {
    const inContext = { tags: [{ id: 'ctx', name: 'in-context' }], similarities: others.map(() => 0) };
    expect(suggest('In-context learning', inContext)).toHaveLength(1);
    expect(suggest('A long context', inContext)).toEqual([]);
  });

  it('trusts a name less when papers that mention it do not carry the tag', () => {
    const named = (byPaper: Record<string, string[]>) =>
      suggest('Designing a protein from scratch', { tagIdsByPaper: byPaper, similarities: others.map(() => 0) }).find((s) => s.tagId === 'protein')?.score ?? 0;
    expect(named({ g1: ['protein'], g2: ['protein'] })).toBeGreaterThan(named({ g1: ['bio'], g2: ['bio'] }));
  });

  it('suggests what linked papers carry, even when their words differ', () => {
    const more = [...others, ...['Chess openings', 'Roman roads', 'Tidal power', 'Bird song'].map((title, i) => paper(`m${i}`, title))];
    expect(suggest('Cooking pasta', { others: more, similarities: more.map(() => 0), linkedIds: new Set(['a1', 'a2']) })[0])
      .toMatchObject({ tagId: 'long', reason: { kind: 'linked', count: 2 } });
  });

  it('does not suggest a tag on the strength of one linked paper', () => {
    expect(suggest('Cooking pasta', { linkedIds: new Set(['a1']) })).toEqual([]);
    // Nor when that paper is similar too: it has one say, not two.
    expect(suggest('Cooking pasta', { linkedIds: new Set(['a1']), similarities: others.map((other) => (other.id === 'a1' ? 0.9 : 0)) })).toEqual([]);
  });

  it('never repeats a tag the paper has, or offers one it may not', () => {
    expect(suggest('A kernel for very long sequences', { selectedTagIds: ['long'] }).map((s) => s.tagId)).not.toContain('long');
    expect(suggest('A kernel for very long sequences', { tags: [] })).toEqual([]);
  });

  it('has nothing to say for an unrelated paper or an empty vault', () => {
    expect(suggest('Medieval trade routes')).toEqual([]);
    expect(suggest('A kernel', { others: [], similarities: [] })).toEqual([]);
  });
});
