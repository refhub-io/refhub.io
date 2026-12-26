import { describe, expect, it } from 'vitest';
import { bibtexPageRange, keywordLinesAsSeparators, meaningfulType, mergeKeywords, normalizePageRange, splitKeywords } from './bibtexFields';

describe('bibtexFields (#492)', () => {
  it('normalizes every range in a page list and keeps the rest', () => {
    expect(normalizePageRange('1--5, 7-9, e12')).toBe('1–5, 7–9, e12');
    expect(normalizePageRange('921–928')).toBe('921–928');
    expect(normalizePageRange('12')).toBe('12');
  });

  it('writes ranges back with a double dash for BibTeX', () => {
    expect(bibtexPageRange('921–928')).toBe('921--928');
    expect(bibtexPageRange('921--928')).toBe('921--928');
    expect(bibtexPageRange('1–5, e12')).toBe('1--5, e12');
  });

  it('splits keywords on commas and semicolons and drops empties', () => {
    expect(splitKeywords('a; b,c ;;')).toEqual(['a', 'b', 'c']);
    expect(splitKeywords(undefined)).toEqual([]);
  });

  it('merges keyword lists keeping the first spelling', () => {
    expect(mergeKeywords(['Design', 'vis'], ['design', 'thesis'])).toEqual(['Design', 'vis', 'thesis']);
  });

  it('drops a type that only repeats the entry type', () => {
    expect(meaningfulType('article', 'Journal Article')).toBeUndefined();
    expect(meaningfulType('inproceedings', 'Conference Proceedings')).toBeUndefined();
    expect(meaningfulType('phdthesis', 'Thesis')).toBeUndefined();
    expect(meaningfulType('phdthesis', 'PhD dissertation')).toBe('PhD dissertation');
    expect(meaningfulType('techreport', 'Technical Memo')).toBe('Technical Memo');
  });
});

describe('keyword line breaks (#492)', () => {
  it('turns each line break into a separator', () => {
    expect(splitKeywords(keywordLinesAsSeparators('interaction\n   taxonomy\r\nvisual analytics'))).toEqual(['interaction', 'taxonomy', 'visual analytics']);
    expect(splitKeywords(keywordLinesAsSeparators('design, evaluation,\n  methodology'))).toEqual(['design', 'evaluation', 'methodology']);
  });
});
