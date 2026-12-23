import { describe, expect, it } from 'vitest';
import { encodeMentions, insertMention, mentionQueryAt, mentionLabel } from './mentions';

describe('mentionQueryAt', () => {
  it('finds an @ query at the caret, at the start or after a space', () => {
    expect(mentionQueryAt('@flash', 6)).toEqual({ start: 0, query: 'flash' });
    expect(mentionQueryAt('what does @flash at', 16)).toEqual({ start: 10, query: 'flash' });
    expect(mentionQueryAt('compare @', 9)).toEqual({ start: 8, query: '' });
  });

  it('allows spaces in a query, but not a new line, an email or a finished mention', () => {
    expect(mentionQueryAt('@future work', 12)).toEqual({ start: 0, query: 'future work' });
    expect(mentionQueryAt('@a\nb', 4)).toBeNull();
    expect(mentionQueryAt('mail me@example.org', 19)).toBeNull();
    expect(mentionQueryAt('@[A paper] and', 14)).toBeNull();
    expect(mentionQueryAt('no mention here', 15)).toBeNull();
  });
});

describe('insertMention', () => {
  it('replaces the @ query with the paper, and puts the caret after it', () => {
    expect(insertMention('what about @fla', 11, 15, 'FlashAttention: Fast')).toEqual({ text: 'what about @[FlashAttention: Fast] ', caret: 35 });
  });

  it('keeps square brackets out of a label', () => {
    expect(mentionLabel('A [draft] title')).toBe('A (draft) title');
  });
});

describe('encodeMentions', () => {
  it('turns each picked paper into its [[item:<id>]] marker, and leaves other text alone', () => {
    const mentions = [{ id: 'p1', label: 'FlashAttention' }, { id: 'p2', label: 'Mixtral of Experts' }];
    expect(encodeMentions('compare @[FlashAttention] with @[Mixtral of Experts] and @[Unknown]', mentions))
      .toBe('compare [[item:p1]] with [[item:p2]] and @[Unknown]');
  });
});
