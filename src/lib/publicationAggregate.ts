// "All papers" entries: library papers, and vault copies standing in for papers the user can't read.
// The server builds the list (library_entries(), #295); formatLibraryCopy shapes a page's stand-ins,
// and the delete dialog places papers with buildEntryIdResolver.
import type { Publication } from '@/types/database';

export interface VaultPublicationLink {
  id: string;
  vault_id: string;
  original_publication_id: string | null;
}

export interface RawVaultPublicationRow {
  id: string;
  vault_id: string;
  created_by: string;
  title: string;
  authors: string[];
  year: number | null;
  journal: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  doi: string | null;
  url: string | null;
  abstract: string | null;
  pdf_url: string | null;
  bibtex_key: string | null;
  publication_type: string;
  notes: string | null;
  booktitle: string | null;
  chapter: string | null;
  edition: string | null;
  editor: string[] | null;
  howpublished: string | null;
  institution: string | null;
  number: string | null;
  organization: string | null;
  publisher: string | null;
  school: string | null;
  series: string | null;
  type: string | null;
  eid: string | null;
  isbn: string | null;
  issn: string | null;
  keywords: string[] | null;
  reading_state?: string;
  important?: boolean;
  created_at: string;
  updated_at: string;
  original_publication_id: string | null;
  section_id?: string | null;
  section_position?: number | null;
  featured?: boolean | null;
  featured_note?: string | null;
  detached_at?: string | null;
}

/** A vault copy as an "all papers" entry: a stand-in, or a copy with no library paper. */
export function formatLibraryCopy(vp: RawVaultPublicationRow): Publication & { original_publication_id: string | null } {
  return {
    id: vp.id,
    user_id: vp.created_by,
    title: vp.title,
    // vault_publications.authors is nullable; every list here calls .length on it.
    authors: vp.authors ?? [],
    year: vp.year,
    journal: vp.journal,
    volume: vp.volume,
    issue: vp.issue,
    pages: vp.pages,
    doi: vp.doi,
    url: vp.url,
    abstract: vp.abstract,
    pdf_url: vp.pdf_url,
    bibtex_key: vp.bibtex_key,
    publication_type: vp.publication_type,
    notes: vp.notes,
    booktitle: vp.booktitle,
    chapter: vp.chapter,
    edition: vp.edition,
    editor: vp.editor,
    howpublished: vp.howpublished,
    institution: vp.institution,
    number: vp.number,
    organization: vp.organization,
    publisher: vp.publisher,
    school: vp.school,
    series: vp.series,
    type: vp.type,
    eid: vp.eid,
    isbn: vp.isbn,
    issn: vp.issn,
    keywords: vp.keywords,
    reading_state: vp.reading_state || 'unread',
    important: vp.important ?? false,
    created_at: vp.created_at,
    updated_at: vp.updated_at,
    original_publication_id: vp.original_publication_id,
    section_id: vp.section_id ?? null,
    section_position: vp.section_position ?? 0,
    featured: vp.featured ?? false,
    featured_note: vp.featured_note ?? null,
  } as Publication & { original_publication_id: string | null };
}

/**
 * Maps a paper id to its "all papers" entry (among `publications`). A vault copy's id goes to its
 * canonical paper's entry, or to the copy standing in for that paper when it isn't readable; a
 * canonical id goes to its stand-in, if it has one. Any other id comes back unchanged, so a
 * standalone copy or a canonical paper maps to itself.
 */
export function buildEntryIdResolver(
  publications: Publication[],
  vaultPublicationLinks: VaultPublicationLink[],
): (id: string) => string {
  const entryIds = new Set(publications.map((pub) => pub.id));
  // Only stand-ins carry original_publication_id: canonical rows have no such column, and copies
  // merged into their canonical paper aren't entries.
  const standInFor = new Map<string, string>();
  publications.forEach((pub) => {
    const original = (pub as Publication & { original_publication_id?: string | null }).original_publication_id;
    if (original) standInFor.set(original, pub.id);
  });
  const linksById = new Map(vaultPublicationLinks.map((link) => [link.id, link]));
  const canonicalEntry = (id: string) => (entryIds.has(id) ? id : standInFor.get(id) ?? id);
  return (id) => canonicalEntry(linksById.get(id)?.original_publication_id || id);
}
