import { describe, it, expect } from 'vitest';
import { syncFeedback } from './publicationSyncFeedback';

describe('syncFeedback', () => {
  it('counts updates and fields in the singular and plural', () => {
    expect(syncFeedback.updatesFound(1).title).toBe('1 Semantic Scholar update found');
    expect(syncFeedback.updatesFound(3).title).toBe('3 Semantic Scholar updates found');
    expect(syncFeedback.applied(1).description).toBe('1 field updated on this paper.');
    expect(syncFeedback.applied(2).description).toBe('2 fields updated on this paper.');
  });

  it('gives every toast an explicit severity, so none is inferred from its text', () => {
    const all = [
      syncFeedback.needsDoi(), syncFeedback.noMatch(), syncFeedback.updatesFound(2), syncFeedback.upToDate(),
      syncFeedback.checkFailed('x'), syncFeedback.applyFailed(), syncFeedback.applied(2),
    ];
    expect(all.map((f) => f.severity)).toEqual(['error', 'warning', 'info', 'info', 'error', 'error', 'success']);
  });

  it('uses the error message when applying fails, and a fallback without one', () => {
    expect(syncFeedback.applyFailed('permission denied').description).toBe('permission denied');
    expect(syncFeedback.applyFailed().description).toMatch(/could not save the selected fields/);
  });
});
