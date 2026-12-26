import { bibtexPageRange, KEYWORD_FIELDS, keywordLinesAsSeparators, meaningfulType, mergeKeywords, normalizePageRange, splitKeywords } from './bibtexFields';
import { Publication } from "@/types/database";
import { supabase } from '@/integrations/supabase/client';
import { getBackendApiBaseUrl } from '@/lib/apiKeys';
import { stripDoiPrefix } from '@/lib/dupeDetection';

const LATEX_ACCENT_CHARS = String.raw`"'` + '`^~=.' + 'uvHckrb';

const LATEX_ACCENT_MAP: Record<string, Record<string, string>> = {
  '"': { a: 'ä', e: 'ë', i: 'ï', o: 'ö', u: 'ü', y: 'ÿ', A: 'Ä', E: 'Ë', I: 'Ï', O: 'Ö', U: 'Ü', Y: 'Ÿ' },
  "'": { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú', y: 'ý', A: 'Á', E: 'É', I: 'Í', O: 'Ó', U: 'Ú', Y: 'Ý' },
  '`': { a: 'à', e: 'è', i: 'ì', o: 'ò', u: 'ù', A: 'À', E: 'È', I: 'Ì', O: 'Ò', U: 'Ù' },
  '^': { a: 'â', e: 'ê', i: 'î', o: 'ô', u: 'û', A: 'Â', E: 'Ê', I: 'Î', O: 'Ô', U: 'Û' },
  '~': { a: 'ã', n: 'ñ', o: 'õ', A: 'Ã', N: 'Ñ', O: 'Õ' },
  '=': { a: 'ā', e: 'ē', i: 'ī', o: 'ō', u: 'ū', A: 'Ā', E: 'Ē', I: 'Ī', O: 'Ō', U: 'Ū' },
  '.': { z: 'ż', Z: 'Ż' },
  u: { a: 'ă', e: 'ĕ', g: 'ğ', i: 'ĭ', o: 'ŏ', u: 'ŭ', A: 'Ă', E: 'Ĕ', G: 'Ğ', I: 'Ĭ', O: 'Ŏ', U: 'Ŭ' },
  v: { c: 'č', d: 'ď', e: 'ě', l: 'ľ', n: 'ň', r: 'ř', s: 'š', t: 'ť', z: 'ž', C: 'Č', D: 'Ď', E: 'Ě', L: 'Ľ', N: 'Ň', R: 'Ř', S: 'Š', T: 'Ť', Z: 'Ž' },
  H: { o: 'ő', u: 'ű', O: 'Ő', U: 'Ű' },
  c: { c: 'ç', s: 'ş', C: 'Ç', S: 'Ş' },
  k: { a: 'ą', e: 'ę', A: 'Ą', E: 'Ę' },
  r: { a: 'å', A: 'Å' },
  b: { o: 'ø', O: 'Ø' },
};

const LATEX_SPECIAL_CHAR_MAP: Record<string, string> = {
  ae: 'æ',
  AE: 'Æ',
  oe: 'œ',
  OE: 'Œ',
  aa: 'å',
  AA: 'Å',
  o: 'ø',
  O: 'Ø',
  l: 'ł',
  L: 'Ł',
  ss: 'ß',
};

const UNICODE_TO_LATEX = new Map<string, string>(
  Object.entries(LATEX_ACCENT_MAP).flatMap(([accent, chars]) =>
    Object.entries(chars).map(([base, unicode]) => [unicode, `{\\${accent}{${base}}}`] as [string, string])
  ).concat(
    Object.entries(LATEX_SPECIAL_CHAR_MAP).map(([command, unicode]) => [unicode, `{\\${command}}`] as [string, string])
  )
);

const SPECIAL_BIBTEX_CHARS: Record<string, string> = {
  '&': String.raw`\&`,
  '%': String.raw`\%`,
  '$': String.raw`\$`,
  '#': String.raw`\#`,
  '_': String.raw`\_`,
};

function accentToUnicode(accent: string, base: string): string {
  return LATEX_ACCENT_MAP[accent]?.[base] ?? base;
}

export function normalizeBibtexImportText(value: string): string {
  let normalized = value;
  const accentClass = LATEX_ACCENT_CHARS.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');

  for (let pass = 0; pass < 3; pass++) {
    normalized = normalized
      .replace(new RegExp(String.raw`\{\\([${accentClass}])\s*\{?([A-Za-z])\}?\}`, 'g'), (_, accent, base) =>
        accentToUnicode(accent, base)
      )
      .replace(new RegExp(String.raw`\\([${accentClass}])\s*\{([A-Za-z])\}`, 'g'), (_, accent, base) =>
        accentToUnicode(accent, base)
      )
      .replace(new RegExp(String.raw`\\([${accentClass}])\s*([A-Za-z])`, 'g'), (_, accent, base) =>
        accentToUnicode(accent, base)
      );
  }

  normalized = normalized.replace(/\{\\([A-Za-z]+)\}/g, (_, command: string) => {
    return LATEX_SPECIAL_CHAR_MAP[command] ?? `\\${command}`;
  });

  normalized = normalized.replace(/\\([{}&#%_$])/g, '$1');

  return normalized.normalize('NFC');
}

// Keys and escaping must match the API's exporter (refhub-io/.netlify src/export.js), so web and
// API/CLI exports agree. src/lib/bibtex-golden.json pins the shared behavior and has an identical
// copy in that repo's tests/fixtures/; change both together.

// Characters a BibTeX key can't contain: whitespace and " # % ' ( ) , = { } \ ~
const INVALID_KEY_CHARS = /[\s"#%'(),={}\\~]/g;

/**
 * Keeps a value's braces balanced, which is what stops it from ending its field early.
 * BibTeX counts every brace when it looks for the end of a field, with or without a
 * backslash in front, so an unmatched brace (and its escaping backslash, if any) is
 * replaced by \textbraceleft{} or \textbraceright{}: LaTeX prints a brace, but the
 * replacement contains only balanced braces. Balanced braces (e.g. {GPU}) stay.
 */
function neutralizeUnbalancedBraces(value: string): string {
  const chars = Array.from(value);
  const open: number[] = [];
  const unmatched = new Set<number>();
  chars.forEach((char, i) => {
    if (char === '{') open.push(i);
    else if (char === '}') {
      if (open.length) open.pop();
      else unmatched.add(i);
    }
  });
  open.forEach((i) => unmatched.add(i));

  let out = '';
  chars.forEach((char, i) => {
    if (!unmatched.has(i)) {
      out += char;
      return;
    }
    const backslashes = out.match(/\\+$/)?.[0].length ?? 0;
    if (backslashes % 2 === 1) out = out.slice(0, -1); // drop the backslash that escaped this brace
    out += char === '{' ? '\\textbraceleft{}' : '\\textbraceright{}';
  });
  return out;
}

function escapeBibtexValue(value: string): string {
  const latex = Array.from(value.normalize('NFC'), (char) =>
    char.charCodeAt(0) > 0x7f ? UNICODE_TO_LATEX.get(char) ?? char : char
  ).join('');
  // Line breaks become spaces: a blank line inside a field typesets as a paragraph break.
  return neutralizeUnbalancedBraces(latex.replace(/[\r\n]+/g, ' '))
    .replace(/[&%$#_]/g, (char) => SPECIAL_BIBTEX_CHARS[char]);
}

function normalizeBibtexKeyPart(value: string): string {
  return normalizeBibtexImportText(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** The citation key: the stored one, else first author's last name + year + first title word. */
export function generateBibtexKey(pub: Pick<Publication, 'bibtex_key' | 'authors' | 'year' | 'title'>): string {
  // A stored key is kept as the user wrote it; only characters a key can't contain are dropped.
  const stored = (pub.bibtex_key || '').replace(INVALID_KEY_CHARS, '');
  if (stored) return stored;

  const firstAuthor = pub.authors?.[0] || 'Unknown';
  const lastName = normalizeBibtexKeyPart(firstAuthor.split(' ').pop() || 'unknown') || 'unknown';
  const year = pub.year || 'nd';
  const titleWord = normalizeBibtexKeyPart(pub.title.split(' ')[0] || 'untitled') || 'untitled';
  
  return `${lastName}${year}${titleWord}`;
}

export type BibtexField = 'title' | 'author' | 'year' | 'journal' | 'volume' | 'number' | 'pages' | 'doi' | 'url' | 'abstract' | 
  'booktitle' | 'chapter' | 'edition' | 'editor' | 'howpublished' | 'institution' | 'organization' | 'publisher' | 'school' | 
  'series' | 'type' | 'eid' | 'isbn' | 'issn' | 'keywords';

const ALL_FIELDS: BibtexField[] = ['title', 'author', 'year', 'journal', 'volume', 'number', 'pages', 'doi', 'url', 'abstract',
  'booktitle', 'chapter', 'edition', 'editor', 'howpublished', 'institution', 'organization', 'publisher', 'school',
  'series', 'type', 'eid', 'isbn', 'issn', 'keywords'];

export function publicationToBibtex(pub: Publication, includedFields?: BibtexField[]): string {
  const key = generateBibtexKey(pub);
  const type = pub.publication_type || 'article';
  const fields: string[] = [];
  
  const fieldsToInclude = includedFields || ALL_FIELDS;

  const appendField = (field: string, value: string | number | null | undefined) => {
    if (value === null || value === undefined || value === '') return;
    fields.push(`  ${field} = {${escapeBibtexValue(String(value))}}`);
  };

  const appendListField = (field: string, values: string[] | null | undefined, separator: string) => {
    const cleaned = values?.map(value => value.trim()).filter(Boolean);
    if (!cleaned || cleaned.length === 0) return;
    appendField(field, cleaned.join(separator));
  };
  
  if (fieldsToInclude.includes('title')) {
    appendField('title', pub.title);
  }
  
  if (fieldsToInclude.includes('author') && pub.authors && pub.authors.length > 0) {
    appendListField('author', pub.authors, ' and ');
  }
  
  if (fieldsToInclude.includes('year') && pub.year) {
    appendField('year', pub.year);
  }
  
  if (fieldsToInclude.includes('journal') && pub.journal) {
    appendField('journal', pub.journal);
  }
  
  if (fieldsToInclude.includes('volume') && pub.volume) {
    appendField('volume', pub.volume);
  }
  
  if (fieldsToInclude.includes('number') && pub.issue) {
    appendField('number', pub.issue);
  }
  
  if (fieldsToInclude.includes('pages') && pub.pages) {
    appendField('pages', bibtexPageRange(pub.pages));
  }
  
  if (fieldsToInclude.includes('doi') && pub.doi) {
    appendField('doi', pub.doi);
  }
  
  if (fieldsToInclude.includes('url') && pub.url) {
    appendField('url', pub.url);
  }
  
  if (fieldsToInclude.includes('abstract') && pub.abstract) {
    appendField('abstract', pub.abstract);
  }

  // Additional BibTeX fields
  if (fieldsToInclude.includes('booktitle') && pub.booktitle) {
    appendField('booktitle', pub.booktitle);
  }

  if (fieldsToInclude.includes('chapter') && pub.chapter) {
    appendField('chapter', pub.chapter);
  }

  if (fieldsToInclude.includes('edition') && pub.edition) {
    appendField('edition', pub.edition);
  }

  if (fieldsToInclude.includes('editor') && pub.editor && pub.editor.length > 0) {
    appendListField('editor', pub.editor, ' and ');
  }

  if (fieldsToInclude.includes('howpublished') && pub.howpublished) {
    appendField('howpublished', pub.howpublished);
  }

  if (fieldsToInclude.includes('institution') && pub.institution) {
    appendField('institution', pub.institution);
  }

  if (fieldsToInclude.includes('organization') && pub.organization) {
    appendField('organization', pub.organization);
  }

  if (fieldsToInclude.includes('publisher') && pub.publisher) {
    appendField('publisher', pub.publisher);
  }

  if (fieldsToInclude.includes('school') && pub.school) {
    appendField('school', pub.school);
  }

  if (fieldsToInclude.includes('series') && pub.series) {
    appendField('series', pub.series);
  }

  if (fieldsToInclude.includes('type') && pub.type) {
    appendField('type', pub.type);
  }

  if (fieldsToInclude.includes('eid') && pub.eid) {
    appendField('eid', pub.eid);
  }

  if (fieldsToInclude.includes('isbn') && pub.isbn) {
    appendField('isbn', pub.isbn);
  }

  if (fieldsToInclude.includes('issn') && pub.issn) {
    appendField('issn', pub.issn);
  }

  if (fieldsToInclude.includes('keywords') && pub.keywords && pub.keywords.length > 0) {
    appendListField('keywords', pub.keywords, ', ');
  }
  
  return `@${type}{${key},\n${fields.join(',\n')}\n}`;
}

export function exportMultipleToBibtex(publications: Publication[]): string {
  return publications.map(pub => publicationToBibtex(pub)).join('\n\n');
}

export function exportMultipleToBibtexWithFields(publications: Publication[], fields: BibtexField[]): string {
  return publications.map(pub => publicationToBibtex(pub, fields)).join('\n\n');
}

export function downloadBibtex(content: string, filename: string = 'references.bib') {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Parse a single BibTeX entry
interface ParsedEntry {
  type: string;
  key: string;
  fields: Record<string, string>;
}

const MONTHS: Record<string, string> = {
  jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
  jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December',
};

/** Strips grouping braces ({LaTeX} -> LaTeX), however deeply nested, then turns LaTeX accents into Unicode. */
function cleanValue(value: string): string {
  let out = value;
  for (let previous: string | null = null; previous !== out;) {
    previous = out;
    out = out.replace(/\{([^{}]*)\}/g, '$1');
  }
  return normalizeBibtexImportText(out.replace(/\s+/g, ' ').trim());
}

const isSpace = (ch: string | undefined) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';

/**
 * Reads one field value starting at `start`: parts joined by `#`, each braced ({...}, nested braces
 * allowed), quoted ("...", braces inside allowed) or bare (a number such as year = 2026, or a macro
 * such as a month abbreviation). Kept in step with the API's src/bibtex.js.
 */
function readValue(text: string, start: number): { value: string; end: number } {
  const parts: string[] = [];
  let i = start;
  for (;;) {
    while (i < text.length && isSpace(text[i])) i++;
    const ch = text[i];
    if (ch === '{') {
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{' && text[j - 1] !== '\\') depth++;
        else if (text[j] === '}' && text[j - 1] !== '\\') depth--;
        j++;
      }
      parts.push(text.slice(i + 1, j - 1));
      i = j;
    } else if (ch === '"') {
      let depth = 0;
      let j = i + 1;
      while (j < text.length && !(text[j] === '"' && depth === 0 && text[j - 1] !== '\\')) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
        j++;
      }
      parts.push(text.slice(i + 1, j));
      i = j + 1;
    } else {
      const bare = /^[^\s,#{}"]+/.exec(text.slice(i));
      if (!bare) break;
      parts.push(MONTHS[bare[0].toLowerCase()] ?? bare[0]);
      i += bare[0].length;
    }
    while (i < text.length && isSpace(text[i])) i++;
    if (text[i] !== '#') break;
    i++;
  }
  return { value: parts.join(''), end: i };
}

function parseBibtexEntry(entry: string): ParsedEntry | null {
  // Match entry type and key: @article{key,
  const headerMatch = entry.match(/@(\w+)\s*\{\s*([^,\s]+)\s*,/i);
  if (!headerMatch) return null;

  const type = headerMatch[1].toLowerCase();
  const key = headerMatch[2];

  const contentStart = entry.indexOf(',') + 1;
  const contentEnd = entry.lastIndexOf('}');
  if (contentStart <= 0 || contentEnd <= contentStart) return null;

  const content = entry.slice(contentStart, contentEnd);
  const fields: Record<string, string> = {};

  let i = 0;
  while (i < content.length) {
    while (i < content.length && (isSpace(content[i]) || content[i] === ',')) i++;
    const name = /^[A-Za-z][\w:.+-]*/.exec(content.slice(i));
    if (!name) break;
    i += name[0].length;
    while (i < content.length && isSpace(content[i])) i++;
    if (content[i] !== '=') {
      // Not a field: skip to the next comma.
      const next = content.indexOf(',', i);
      if (next === -1) break;
      i = next;
      continue;
    }
    const { value, end } = readValue(content, i + 1);
    i = end;
    const field = name[0].toLowerCase();
    // In keyword lists a line break separates keywords (EndNote puts one per line), so it's kept
    // as a separator before whitespace is squeezed.
    const cleaned = cleanValue(KEYWORD_FIELDS.has(field) ? keywordLinesAsSeparators(value) : value);
    if (cleaned) fields[field] = cleaned;
  }

  return { type, key, fields };
}

// The BibTeX/BibLaTeX fields a paper can store; anything else is reported as skipped.
const STORED_FIELDS = new Set([
  'title', 'author', 'year', 'date', 'journal', 'journaltitle', 'volume', 'number', 'pages', 'doi', 'url',
  'abstract', 'booktitle', 'chapter', 'edition', 'editor', 'howpublished', 'institution', 'organization',
  'publisher', 'school', 'series', 'type', 'eid', 'isbn', 'issn', 'keywords', 'eprint', 'eprinttype', 'archiveprefix',
  'mendeley-tags',
]);

/** An arXiv eprint's abstract page, when the entry says it's one. */
function arxivUrl(fields: Record<string, string>): string | undefined {
  const kind = (fields.eprinttype || fields.archiveprefix || '').toLowerCase();
  return fields.eprint && kind === 'arxiv' ? `https://arxiv.org/abs/${fields.eprint}` : undefined;
}

/** "not stored (no matching field): address, month", or '' when every field was kept. */
export function describeSkippedFields(entries: ParsedBibtexEntry[]): string {
  const names = [...new Set(entries.flatMap((entry) => entry.skippedFields))].sort();
  return names.length > 0 ? `not stored (no matching field): ${names.join(', ')}` : '';
}

export interface ParsedBibtexEntry {
  publication: Partial<Publication>;
  /** Fields refhub has no place for (address, month, note, ...). */
  skippedFields: string[];
}

/** Parses BibTeX into papers, keeping the ones you see. See parseBibtexWithSkipped for what was left out. */
export function parseBibtex(bibtexContent: string): Partial<Publication>[] {
  return parseBibtexWithSkipped(bibtexContent).map((entry) => entry.publication);
}

/**
 * Parses BibTeX into papers, each with the fields refhub has no place for. Values may be braced,
 * quoted or bare (year = 2026, {2026}, "2026"); BibLaTeX's date, journaltitle and arXiv eprints map
 * to year, journal and url.
 */
export function parseBibtexWithSkipped(bibtexContent: string): ParsedBibtexEntry[] {
  const publications: ParsedBibtexEntry[] = [];
  
  // Split into entries by finding balanced braces after @type{
  const entries: string[] = [];
  let i = 0;
  const content = bibtexContent;
  
  while (i < content.length) {
    // Find next @ that starts an entry type
    const atIndex = content.indexOf('@', i);
    if (atIndex === -1) break;
    
    // Check if it's a valid entry start (@ followed by word characters)
    const afterAt = content.slice(atIndex + 1);
    const typeMatch = afterAt.match(/^(\w+)\s*\{/);
    if (!typeMatch) {
      i = atIndex + 1;
      continue;
    }
    
    // Find the opening brace
    const braceStart = atIndex + 1 + typeMatch[0].indexOf('{');
    
    // Find matching closing brace
    let braceDepth = 0;
    let entryEnd = -1;
    for (let j = braceStart; j < content.length; j++) {
      if (content[j] === '{') {
        braceDepth++;
      } else if (content[j] === '}') {
        braceDepth--;
        if (braceDepth === 0) {
          entryEnd = j + 1;
          break;
        }
      }
    }
    
    if (entryEnd > atIndex) {
      entries.push(content.slice(atIndex, entryEnd));
      i = entryEnd;
    } else {
      i = atIndex + 1;
    }
  }
  
  for (const entry of entries) {
    const parsed = parseBibtexEntry(entry);
    if (!parsed) continue;
    
    const { type, key, fields } = parsed;
    
    // Parse authors - split by " and "
    const authors = fields.author
      ? fields.author.split(/\s+and\s+/i).map(a => a.trim())
      : [];

    // Parse editors - split by " and "
    const editor = fields.editor
      ? fields.editor.split(/\s+and\s+/i).map(e => e.trim())
      : [];

    // Keywords split on commas or semicolons; Mendeley's own tags (mendeley-tags) join them.
    const keywords = mergeKeywords(splitKeywords(fields.keywords), splitKeywords(fields['mendeley-tags']));
    
    // year = 2026, {2026} and "2026" read the same; BibLaTeX's date (2026-05-01) gives the year too.
    const yearSource = fields.year ?? fields.date;
    const year = yearSource ? parseInt(yearSource, 10) : undefined;
    
    // Keep publication type as-is from the BibTeX entry
    const publicationType = type;
    
    const publication: Partial<Publication> = {
      title: fields.title?.trim() || 'Untitled',
      authors,
      year: isNaN(year!) ? undefined : year,
      journal: fields.journal || fields.journaltitle || undefined,
      volume: fields.volume || undefined,
      issue: fields.number || undefined,
      pages: fields.pages ? normalizePageRange(fields.pages) : undefined,
      doi: fields.doi || undefined,
      url: fields.url || arxivUrl(fields),
      abstract: fields.abstract || undefined,
      bibtex_key: key,
      publication_type: publicationType,
      // Additional BibTeX fields
      booktitle: fields.booktitle || undefined,
      chapter: fields.chapter || undefined,
      edition: fields.edition || undefined,
      editor: editor.length > 0 ? editor : undefined,
      howpublished: fields.howpublished || undefined,
      institution: fields.institution || undefined,
      number: fields.number || undefined,
      organization: fields.organization || undefined,
      publisher: fields.publisher || undefined,
      school: fields.school || undefined,
      series: fields.series || undefined,
      type: meaningfulType(type, fields.type),
      eid: fields.eid || undefined,
      isbn: fields.isbn || undefined,
      issn: fields.issn || undefined,
      keywords: keywords.length > 0 ? keywords : undefined,
    };
    publications.push({ publication, skippedFields: Object.keys(fields).filter((name) => !STORED_FIELDS.has(name)) });
  }

  return publications;
}

// DOI lookup using CrossRef API
export interface DOIMetadata {
  title: string;
  authors: string[];
  year?: number;
  journal?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi: string;
  url?: string;
  abstract?: string;
  type?: string;
}

export async function getAccessToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;

  const accessToken = data.session?.access_token;
  if (!accessToken) {
    throw new Error('No authenticated session available for DOI metadata requests.');
  }

  return accessToken;
}

function cleanDOI(doi: string): string {
  // The shared prefix stripping (lib/dupeDetection), which also handles http://dx.doi.org/.
  return stripDoiPrefix(doi);
}

/**
 * A DOI's metadata, through the API (#268): it asks CrossRef, then OpenAlex, then Semantic
 * Scholar, and maps their records the way this file used to from the browser. Signed-in only, as
 * every caller is.
 */
export async function fetchDOIMetadata(doi: string): Promise<DOIMetadata> {
  const cleanDoi = cleanDOI(doi);
  const accessToken = await getAccessToken();
  const response = await fetch(`${getBackendApiBaseUrl()}/semantic-scholar/doi-metadata`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ doi: cleanDoi }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `DOI lookup failed (${response.status})`);
  }
  const metadata = (payload?.data as DOIMetadata | null) ?? null;
  if (!metadata) throw new Error('DOI not found in CrossRef, OpenAlex, or Semantic Scholar');
  return metadata;
}
