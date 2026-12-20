import { describe, expect, it } from 'vitest';
import { allWords, tfidfSimilarities, topicalWords } from './tfidf';

const words = (text: string) => topicalWords(allWords(text));

describe('topicalWords', () => {
  it('keeps what can say a topic: no stopwords, numbers or plurals, and no LaTeX', () => {
    expect(words('We propose {Transformers} for 3 large state-space tasks')).toEqual(['transformer', 'large', 'state', 'space', 'task']);
  });

  it('leaves words that only look plural alone', () => {
    expect(words('analysis loss corpus')).toEqual(['analysis', 'loss', 'corpus']);
  });
});

describe('tfidfSimilarities', () => {
  const score = (text: string, ...others: string[]) => tfidfSimilarities(words(text), others.map(words));

  it('ranks a shared rare word above a shared common one', () => {
    const [rare, common] = score('sparse attention model', 'sparse kernels', 'model zoo', 'model serving', 'model cards');
    expect(rare).toBeGreaterThan(common);
  });

  it('is 1 for the same text and 0 for nothing in common', () => {
    const [same, none] = score('graph drawing', 'graph drawing', 'protein folding');
    expect(same).toBeCloseTo(1);
    expect(none).toBe(0);
  });

  it('counts a word that all the texts share', () => {
    const scores = score('graph drawing', 'graph layout', 'graph aesthetics');
    expect(Math.min(...scores)).toBeGreaterThan(0);
  });

  it('is 0, not NaN, for empty texts', () => {
    expect(score('', 'graph drawing', '')).toEqual([0, 0]);
    expect(score('graph drawing')).toEqual([]);
  });
});
