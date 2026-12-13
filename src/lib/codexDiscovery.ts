import type { Publication, Vault, Tag } from '@/types/database';
import type { RawVaultPublicationRow } from './publicationAggregate';

export function normalizeTopic(raw: string): string {
  // Hyphens are treated as word separators, same as whitespace, so a tag or
  // keyword literally spelled with a hyphen (e.g. "covid-19", "eye-tracking")
  // normalizes identically to the same phrase reached via a slug (where a
  // space becomes a hyphen). Without this, matching would silently miss
  // hyphenated terms whenever the topic arrived from a URL slug.
  return raw.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

export function topicToSlug(topic: string): string {
  // encodeURIComponent keeps the slug safe as a single `/codex/topic/:topicSlug`
  // path segment even when the topic contains characters like `/`, `#`, `?`,
  // or `%` (e.g. a keyword such as "HCI/CSCW"). React Router's useParams
  // decodes this again before slugToTopic sees it.
  return encodeURIComponent(topic.trim().toLowerCase().replace(/\s+/g, '-'));
}

export function slugToTopic(slug: string): string {
  // React Router's useParams already URL-decodes most percent-escapes, but a
  // slug can also reach here directly (e.g. from a hand-typed URL or a stray
  // double-encode), so decode defensively here too. normalizeTopic treats
  // hyphens as separators, so the space-to-hyphen conversion performed by
  // topicToSlug is undone as part of normalization — this reliably
  // reconstructs the same normalized topic string that was slugified, so it
  // affects neither display nor which papers match (both sides of every
  // comparison go through normalizeTopic).
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    decoded = slug;
  }
  return normalizeTopic(decoded);
}

export type TopicMatchSignal =
  | { type: 'tag'; value: string }
  | { type: 'keyword'; value: string }
  | { type: 'notes'; snippet: string }
  | { type: 'citation'; viaPublicationId: string };

export interface TopicMatch {
  publication: Publication;
  vault: Vault;
  signals: TopicMatchSignal[];
  /** The publication's full tag list (not just the ones that produced a
   * `tag` signal) — optional because many existing tests construct
   * TopicMatch literals without it; treat a missing value as `[]`. */
  tags?: Tag[];
}

export type TopicSortMode = 'relevance' | 'recent' | 'popular' | 'connected';

export interface VaultPopularity {
  favorites: number;
  forks: number;
}

function isDirectMatch(match: TopicMatch): boolean {
  return match.signals.some((s) => s.type !== 'citation');
}

export function sortTopicMatches(
  matches: TopicMatch[],
  mode: TopicSortMode,
  vaultPopularity: Record<string, VaultPopularity>,
  relationCounts: Record<string, number>,
): TopicMatch[] {
  const copy = [...matches];
  switch (mode) {
    case 'recent':
      return copy.sort((a, b) => b.publication.created_at.localeCompare(a.publication.created_at));
    case 'popular':
      return copy.sort((a, b) => {
        const pa = vaultPopularity[a.vault.id] || { favorites: 0, forks: 0 };
        const pb = vaultPopularity[b.vault.id] || { favorites: 0, forks: 0 };
        return (pb.favorites + pb.forks) - (pa.favorites + pa.forks);
      });
    case 'connected':
      return copy.sort((a, b) => (relationCounts[b.publication.id] || 0) - (relationCounts[a.publication.id] || 0));
    case 'relevance':
    default:
      return copy.sort((a, b) => {
        const directDiff = Number(isDirectMatch(b)) - Number(isDirectMatch(a));
        if (directDiff !== 0) return directDiff;
        return b.signals.length - a.signals.length;
      });
  }
}

export function rawRowToPublication(row: RawVaultPublicationRow): Publication {
  return {
    id: row.id,
    user_id: row.created_by ?? '',
    title: row.title,
    authors: row.authors,
    year: row.year,
    journal: row.journal,
    volume: row.volume,
    issue: row.issue,
    pages: row.pages,
    doi: row.doi,
    url: row.url,
    abstract: row.abstract,
    pdf_url: row.pdf_url,
    bibtex_key: row.bibtex_key,
    publication_type: row.publication_type,
    notes: row.notes,
    booktitle: row.booktitle,
    chapter: row.chapter,
    edition: row.edition,
    editor: row.editor,
    howpublished: row.howpublished,
    institution: row.institution,
    number: row.number,
    organization: row.organization,
    publisher: row.publisher,
    school: row.school,
    series: row.series,
    type: row.type,
    eid: row.eid,
    isbn: row.isbn,
    issn: row.issn,
    keywords: row.keywords,
    reading_state: 'unread',
    important: false,
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? '',
  };
}
