/**
 * Client-side duplicate detection for publications: string normalization,
 * similarity primitives, configurable pair scoring, and blocked candidate
 * generation. Pure functions, no I/O.
 */

/** lowercase, strip LaTeX commands/escapes + braces, strip accents, drop punctuation, collapse whitespace */
export function normalizeBiblioString(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/\\[a-zA-Z]+/g, '') // latex commands: \textit, \c — removed without splitting words
    .replace(/\\[^a-zA-Z\s]/g, '') // accent escapes: \" \' \^ \~ \` \=
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // combining marks left by NFKD
    .replace(/[{}]/g, '') // braces removed (not spaced) so {\"u} variants stay one word
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ') // remaining punctuation
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips the URL and `doi:` prefixes a DOI is often pasted with (https://doi.org/,
 * http://dx.doi.org/, www.doi.org, doi:), keeping its case, since lookups want the DOI as written.
 */
export function stripDoiPrefix(doi: string | null | undefined): string {
  if (!doi) return '';
  return doi
    .trim()
    .replace(/^https?:\/\/(dx\.|www\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
}

/** The comparable form of a DOI: prefixes stripped and lowercased (DOIs are case-insensitive). */
export function normalizeDoi(doi: string | null | undefined): string {
  return stripDoiPrefix(doi).toLowerCase();
}

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);

/**
 * The comparable last name of one author string: the last word of the family name, so name
 * particles don't matter ("van Beethoven, Ludwig" and "Ludwig van Beethoven" are both
 * "beethoven"). Handles "Last, First", BibTeX's "Last, Jr, First" and "First Last", and drops a
 * trailing Jr/Sr/II–IV.
 */
export function normalizeLastName(author: string): string {
  const family = author.includes(',') ? author.slice(0, author.indexOf(',')) : author;
  const tokens = normalizeBiblioString(family).split(' ').filter(Boolean);
  while (tokens.length > 1 && NAME_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens[tokens.length - 1] ?? '';
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = curr;
  }
  return prev[b.length];
}

/** normalized Levenshtein similarity in 0..1 (0 when both empty) */
export function similarityRatio(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  if (max === 0) return 0;
  return 1 - levenshtein(a, b) / max;
}

/** similarityRatio over alphabetically sorted tokens — order-insensitive */
export function tokenSortRatio(a: string, b: string): number {
  const sortTokens = (s: string) => s.split(' ').filter(Boolean).sort().join(' ');
  return similarityRatio(sortTokens(a), sortTokens(b));
}

/** Jaccard overlap of normalized author last names */
export function lastNameJaccard(a?: string[] | null, b?: string[] | null): number {
  const setA = new Set((a ?? []).map(normalizeLastName).filter(Boolean));
  const setB = new Set((b ?? []).map(normalizeLastName).filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const name of setA) if (setB.has(name)) intersection++;
  return intersection / (setA.size + setB.size - intersection);
}

export type DupeSignal = 'title' | 'authors' | 'year' | 'venue';

export interface SignalConfig {
  enabled: boolean;
  weight: number;
}

export interface DupeHeuristicConfig {
  signals: Record<DupeSignal, SignalConfig>;
  /** an exact DOI match forces the pair score to 1 */
  doiShortCircuit: boolean;
  /** pairs scoring at or above this are reported (0..1) */
  threshold: number;
}

export type DupePresetName = 'strict' | 'balanced' | 'loose';

export const DUPE_PRESETS: Record<DupePresetName, DupeHeuristicConfig> = {
  strict: {
    signals: {
      title: { enabled: true, weight: 0.7 },
      authors: { enabled: true, weight: 0.2 },
      year: { enabled: true, weight: 0.1 },
      venue: { enabled: false, weight: 0.1 },
    },
    doiShortCircuit: true,
    threshold: 0.9,
  },
  balanced: {
    signals: {
      title: { enabled: true, weight: 0.5 },
      authors: { enabled: true, weight: 0.25 },
      year: { enabled: true, weight: 0.15 },
      venue: { enabled: true, weight: 0.1 },
    },
    doiShortCircuit: true,
    threshold: 0.75,
  },
  loose: {
    signals: {
      title: { enabled: true, weight: 0.5 },
      authors: { enabled: true, weight: 0.25 },
      year: { enabled: true, weight: 0.15 },
      venue: { enabled: true, weight: 0.1 },
    },
    doiShortCircuit: true,
    threshold: 0.6,
  },
};

/** minimal publication shape the detector needs; Publication rows satisfy it */
export interface DupeCheckable {
  id?: string;
  title?: string | null;
  authors?: string[] | null;
  year?: number | null;
  journal?: string | null;
  booktitle?: string | null;
  doi?: string | null;
}

export interface SignalScore {
  signal: DupeSignal | 'doi';
  score: number;
  weight: number;
}

export interface PairScore {
  score: number;
  doiMatch: boolean;
  breakdown: SignalScore[];
}

const venueOf = (p: DupeCheckable) => p.journal || p.booktitle || '';

interface NormalizedFields {
  doi: string;
  /** title tokens, sorted, as tokenSortRatio compares them */
  sortedTitle: string;
  /** character counts of sortedTitle, for characterBoundRatio */
  titleCounts: Uint16Array;
  lastNames: Set<string>;
  venue: string;
  venueCounts: Uint16Array;
}

// Normalizing is most of a comparison's cost outside Levenshtein, and each paper is compared with
// many others: keep its normalized fields for as long as the object lives. Objects are replaced,
// not edited, when a paper changes, so a cached entry never goes stale.
const normalizedCache = new WeakMap<object, NormalizedFields>();

function normalizedFields(p: DupeCheckable): NormalizedFields {
  const cached = normalizedCache.get(p);
  if (cached) return cached;
  const sortedTitle = normalizeBiblioString(p.title).split(' ').filter(Boolean).sort().join(' ');
  const venue = normalizeBiblioString(venueOf(p));
  const fields: NormalizedFields = {
    doi: normalizeDoi(p.doi),
    sortedTitle,
    titleCounts: characterCounts(sortedTitle),
    lastNames: new Set((p.authors ?? []).map(normalizeLastName).filter(Boolean)),
    venue,
    venueCounts: characterCounts(venue),
  };
  normalizedCache.set(p, fields);
  return fields;
}

const jaccard = (a: Set<string>, b: Set<string>) => {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const name of a) if (b.has(name)) intersection++;
  return intersection / (a.size + b.size - intersection);
};

// Normalized strings hold only a-z, 0-9 and spaces; anything else shares the last slot.
const CHAR_SLOTS = 38;
function characterCounts(value: string): Uint16Array {
  const counts = new Uint16Array(CHAR_SLOTS);
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    counts[c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : c === 32 ? 36 : 37]++;
  }
  return counts;
}

/**
 * An upper bound on similarityRatio(a, b), from character counts alone. Each edit changes at most
 * one character's count up and one down, so the edit distance is at least the larger of the total
 * surplus and the total shortfall of a's counts against b's. Never below the true ratio; usually
 * far tighter than the length ratio for unrelated titles.
 */
function characterBoundRatio(a: string, b: string, countsA: Uint16Array, countsB: Uint16Array): number {
  const max = Math.max(a.length, b.length);
  if (max === 0) return 0;
  let surplus = 0;
  let shortfall = 0;
  for (let i = 0; i < CHAR_SLOTS; i++) {
    const d = countsA[i] - countsB[i];
    if (d > 0) surplus += d;
    else shortfall -= d;
  }
  return 1 - Math.max(surplus, shortfall) / max;
}

/**
 * Weighted score over the enabled signals. Signals missing on either side are
 * excluded from the weight normalization so sparse metadata isn't punished.
 */
export function scorePair(a: DupeCheckable, b: DupeCheckable, config: DupeHeuristicConfig): PairScore {
  return scorePairAtLeast(a, b, config, -Infinity) as PairScore;
}

/**
 * scorePair, but gives up (returns null) as soon as the pair can't reach `floor`: before the
 * expensive title and venue comparisons, it bounds them by their lengths. A pair that could reach
 * the floor is scored exactly as scorePair scores it.
 */
function scorePairAtLeast(a: DupeCheckable, b: DupeCheckable, config: DupeHeuristicConfig, floor: number): PairScore | null {
  const na = normalizedFields(a);
  const nb = normalizedFields(b);
  const doiMatch = Boolean(na.doi && nb.doi && na.doi === nb.doi);
  if (doiMatch && config.doiShortCircuit) {
    return { score: 1, doiMatch, breakdown: [{ signal: 'doi', score: 1, weight: 0 }, ...scoreSignals(a, b, na, nb, config).breakdown] };
  }

  const { signals } = config;
  const titleOn = signals.title.enabled && Boolean(a.title && b.title);
  const venueOn = signals.venue.enabled && Boolean(venueOf(a) && venueOf(b));
  if (floor > -Infinity && (titleOn || venueOn)) {
    // Best case: authors and year score what they score (both cheap), and title and venue their
    // character-count bounds, so a pair that can't reach the floor skips Levenshtein.
    let total = 0;
    let best = 0;
    const add = (on: boolean, weight: number, score: () => number) => { if (on) { total += weight; best += weight * score(); } };
    add(titleOn, signals.title.weight, () => characterBoundRatio(na.sortedTitle, nb.sortedTitle, na.titleCounts, nb.titleCounts));
    add(signals.authors.enabled && Boolean(a.authors?.length && b.authors?.length), signals.authors.weight, () => jaccard(na.lastNames, nb.lastNames));
    add(signals.year.enabled && a.year != null && b.year != null, signals.year.weight, () => yearScore(a, b));
    add(venueOn, signals.venue.weight, () => characterBoundRatio(na.venue, nb.venue, na.venueCounts, nb.venueCounts));
    if (total > 0 && best / total < floor) return null;
  }
  return scoreSignals(a, b, na, nb, config, doiMatch);
}

const yearScore = (a: DupeCheckable, b: DupeCheckable) => (a.year === b.year ? 1 : Math.abs((a.year ?? 0) - (b.year ?? 0)) === 1 ? 0.5 : 0);

function scoreSignals(
  a: DupeCheckable,
  b: DupeCheckable,
  na: NormalizedFields,
  nb: NormalizedFields,
  config: DupeHeuristicConfig,
  doiMatch = false,
): PairScore {
  const { signals } = config;
  const breakdown: SignalScore[] = [];
  let totalWeight = 0;
  let weighted = 0;
  const add = (signal: DupeSignal, available: boolean, score: () => number) => {
    const cfg = signals[signal];
    if (!cfg.enabled || !available) return;
    const value = score();
    totalWeight += cfg.weight;
    weighted += cfg.weight * value;
    breakdown.push({ signal, score: value, weight: cfg.weight });
  };
  add('title', Boolean(a.title && b.title), () => similarityRatio(na.sortedTitle, nb.sortedTitle));
  add('authors', Boolean(a.authors?.length && b.authors?.length), () => jaccard(na.lastNames, nb.lastNames));
  add('year', a.year != null && b.year != null, () => yearScore(a, b));
  add('venue', Boolean(venueOf(a) && venueOf(b)), () => similarityRatio(na.venue, nb.venue));
  return { score: totalWeight > 0 ? weighted / totalWeight : 0, doiMatch, breakdown };
}

export interface DupeCandidate<T extends DupeCheckable = DupeCheckable> {
  left: T;
  right: T;
  result: PairScore;
}

/**
 * Blocked O(n·b) candidate generation: papers are only compared when they
 * share a block key (year or year+1, first-author last name, first title
 * token, or normalized DOI), then scored and filtered by the threshold.
 */
export function findDuplicateCandidates<T extends DupeCheckable>(
  pubs: T[],
  config: DupeHeuristicConfig,
): DupeCandidate<T>[] {
  const blocks = new Map<string, number[]>();
  const add = (key: string, index: number) => {
    const bucket = blocks.get(key);
    if (bucket) bucket.push(index);
    else blocks.set(key, [index]);
  };

  pubs.forEach((p, i) => {
    if (p.year != null) {
      add(`y:${p.year}`, i);
      add(`y:${p.year + 1}`, i);
    }
    const firstAuthor = p.authors?.[0] ? normalizeLastName(p.authors[0]) : '';
    if (firstAuthor) add(`a:${firstAuthor}`, i);
    const firstToken = normalizeBiblioString(p.title).split(' ')[0];
    if (firstToken) add(`t:${firstToken}`, i);
    const { doi } = normalizedFields(p);
    if (doi) add(`d:${doi}`, i);
  });

  const seen = new Set<number>(); // i * n + j: a string key per pair costs more than scoring most pairs
  const out: DupeCandidate<T>[] = [];
  for (const indices of blocks.values()) {
    if (indices.length < 2) continue;
    for (let x = 0; x < indices.length; x++) {
      for (let y = x + 1; y < indices.length; y++) {
        const i = Math.min(indices[x], indices[y]);
        const j = Math.max(indices[x], indices[y]);
        if (i === j) continue;
        const key = i * pubs.length + j;
        if (seen.has(key)) continue;
        seen.add(key);
        const result = scorePairAtLeast(pubs[i], pubs[j], config, config.threshold);
        if (result && result.score >= config.threshold) out.push({ left: pubs[i], right: pubs[j], result });
      }
    }
  }
  return out.sort((a, b) => b.result.score - a.result.score);
}

export interface DuplicateMatch<T> {
  /** 'doi': same normalized DOI, a definite duplicate. 'similar': strict title/author/year match. */
  kind: 'doi' | 'similar';
  publication: T;
}

/**
 * The one "is this paper already here?" rule, for manual add, import, the inbox and vault augment.
 * The same normalized DOI is a definite duplicate (manual add blocks it). Otherwise the best match
 * at or above the strict preset's threshold (title-heavy, 0.9) is a 'similar' warning the user can
 * override. The strict preset avoids flagging distinct papers in a series from the same group,
 * venue and year, which the balanced preset does.
 */
export function findDuplicate<T extends DupeCheckable>(
  candidate: DupeCheckable,
  existing: T[],
  options: { excludeId?: string } = {},
): DuplicateMatch<T> | null {
  const pool = options.excludeId ? existing.filter((pub) => pub.id !== options.excludeId) : existing;
  const doi = normalizeDoi(candidate.doi);
  if (doi) {
    const byDoi = pool.find((pub) => normalizedFields(pub).doi === doi);
    if (byDoi) return { kind: 'doi', publication: byDoi };
  }
  const preset = DUPE_PRESETS.strict;
  const withoutDoi = { ...candidate, doi: null };
  let best: { publication: T; score: number } | null = null;
  for (const pub of pool) {
    // Pairs that can't beat the threshold, or the best so far, are skipped before Levenshtein.
    const result = scorePairAtLeast(withoutDoi, pub, preset, Math.max(preset.threshold, best?.score ?? 0));
    if (result && result.score >= preset.threshold && (!best || result.score > best.score)) best = { publication: pub, score: result.score };
  }
  return best ? { kind: 'similar', publication: best.publication } : null;
}

/** Stand-ins for the authors a record leaves out: BibTeX's "and others", and "et al.". */
const AUTHOR_PLACEHOLDERS = new Set(['others', 'al']);

const namedAuthors = (fields: NormalizedFields) => [...fields.lastNames].filter((name) => !AUTHOR_PLACEHOLDERS.has(name));

/**
 * Whether two records describe the same paper although one lists only some of its authors: the
 * same title, years at most one apart (a preprint and its publication) where both are known, and
 * every author one side names is on the other. The strict preset misses these, because its author
 * score counts a name missing from one list the same as a different author.
 *
 * Looser evidence than findDuplicate asks for, so it's only for suggestions the user can dismiss,
 * never for blocking or merging papers.
 */
export function matchesWithPartialAuthors(a: DupeCheckable, b: DupeCheckable): boolean {
  const na = normalizedFields(a);
  const nb = normalizedFields(b);
  if (!na.sortedTitle || na.sortedTitle !== nb.sortedTitle) return false;
  if (a.year != null && b.year != null && Math.abs(a.year - b.year) > 1) return false;
  const [fewer, more] = [namedAuthors(na), namedAuthors(nb)].sort((x, y) => x.length - y.length);
  return fewer.length > 0 && fewer.every((name) => more.includes(name));
}
