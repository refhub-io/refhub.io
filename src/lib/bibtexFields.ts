// How some BibTeX fields read on import and write on export (#492). Kept in step with the API's
// src/bibtexFields.js; the shared fixtures bibtex-import-golden.json and bibtex-golden.json pin both.

const PAGE = '[A-Za-z]{0,3}\\d+[A-Za-z]?';
const RANGE = new RegExp(`^(${PAGE})\\s*(?:-{1,3}|–|—)\\s*(${PAGE})$`);

/** Each "921--928", "921-928" or "921 – 928" in a page list as "921–928"; anything else as written. */
export function normalizePageRange(pages: string): string {
  return pages
    .split(',')
    .map((part) => {
      const trimmed = part.trim();
      const range = RANGE.exec(trimmed);
      return range ? `${range[1]}–${range[2]}` : trimmed;
    })
    .join(', ');
}

/** Page ranges with BibTeX's double dash ("921--928"), for export. */
export function bibtexPageRange(pages: string): string {
  return normalizePageRange(pages).replace(new RegExp(`(${PAGE})–(${PAGE})`, 'g'), '$1--$2');
}

/** Fields that hold keyword lists. */
export const KEYWORD_FIELDS = new Set(['keywords', 'mendeley-tags']);

/** A raw keyword value with each line break turned into a separator (";"), for EndNote's one-per-line lists. */
export function keywordLinesAsSeparators(value: string): string {
  return value.replace(/[ \t]*\r?\n\s*/g, ';');
}

/** A keywords value split on commas or semicolons (Paperpile writes "thesis;design"). */
export function splitKeywords(value: string | undefined): string[] {
  return value ? value.split(/[,;]/).map((k) => k.trim()).filter(Boolean) : [];
}

/** Keyword lists joined in order, without repeats (compared ignoring case). */
export function mergeKeywords(...lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const keyword of lists.flat()) {
    const folded = keyword.toLowerCase();
    if (seen.has(folded)) continue;
    seen.add(folded);
    out.push(keyword);
  }
  return out;
}

// EndNote writes its own reference type into `type` (`type = {Journal Article}`); refhub's `type`
// is BibTeX's (a thesis or report kind). These only repeat the entry type.
const REFERENCE_TYPE_NAMES: Record<string, string[]> = {
  article: ['journal article', 'magazine article', 'newspaper article', 'electronic article'],
  inproceedings: ['conference proceedings', 'conference paper'],
  conference: ['conference proceedings', 'conference paper'],
  proceedings: ['conference proceedings'],
  book: ['book', 'edited book', 'electronic book'],
  inbook: ['book section'],
  incollection: ['book section'],
  phdthesis: ['thesis'],
  mastersthesis: ['thesis'],
  techreport: ['report'],
  misc: ['generic', 'web page'],
  unpublished: ['unpublished work', 'manuscript'],
};

/** The `type` field, or undefined when it only names the entry type again. */
export function meaningfulType(entryType: string, type: string | undefined): string | undefined {
  if (!type) return undefined;
  const names = REFERENCE_TYPE_NAMES[entryType.toLowerCase()] ?? [];
  return names.includes(type.trim().toLowerCase()) ? undefined : type;
}
