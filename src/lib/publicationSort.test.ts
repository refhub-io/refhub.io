import { describe, expect, it } from 'vitest';
import { SORT_FIELD_OPTIONS } from './publicationSort';

describe('SORT_FIELD_OPTIONS', () => {
  it('includes reading_state and important with sensible default directions', () => {
    const readingState = SORT_FIELD_OPTIONS.find((o) => o.field === 'reading_state');
    const important = SORT_FIELD_OPTIONS.find((o) => o.field === 'important');

    expect(readingState?.defaultDirection).toBe('asc');
    expect(important?.defaultDirection).toBe('desc');
  });
});
