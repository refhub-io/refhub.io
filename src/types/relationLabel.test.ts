import { describe, expect, it } from 'vitest';
import { RELATION_TYPES, relationLabel } from './database';

describe('relationLabel', () => {
  it('reads a relation from either end', () => {
    expect(relationLabel('cites', 'outgoing')).toBe('Cites');
    expect(relationLabel('cites', 'incoming')).toBe('Cited by');
    expect(relationLabel('builds_on', 'incoming')).toBe('Built on by');
    expect(relationLabel('related', 'incoming')).toBe('Related');
  });

  it('has a reading from the other end for every type, never "is … by"', () => {
    for (const type of RELATION_TYPES) {
      const inverse = relationLabel(type.value, 'incoming');
      expect(inverse).not.toMatch(/^is /i);
      expect(inverse).not.toBe('');
    }
  });

  it('shows an unknown type as it is', () => {
    expect(relationLabel('supersedes', 'incoming')).toBe('supersedes');
  });
});
