import type { Publication } from '@/types/database';
import type { RawVaultPublicationRow } from '@/lib/publicationAggregate';

/** A vault_publications row as it arrives: a full row, a realtime payload, or an optimistic copy. */
export type VaultPublicationInput = Pick<RawVaultPublicationRow, 'id' | 'created_by' | 'title'> &
  Partial<Omit<RawVaultPublicationRow, 'id' | 'created_by' | 'title'>>;

/** Converts a raw vault_publications row (DB shape or realtime payload) to a Publication. */
export function formatVaultPublication(vp: VaultPublicationInput): Publication {
  // A partial row (a realtime payload can omit unchanged large columns, such as notes) leaves
  // those fields undefined rather than null, on purpose: undefined means "not in this payload".
  // The vault page merges a payload onto the existing paper before formatting, and this must not
  // turn an omitted field into a cleared one (#164). Publication's types don't model "absent",
  // hence the one cast below.
  const publication = {
    id: vp.id,
    user_id: vp.created_by,
    title: vp.title,
    authors: vp.authors || [],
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
    publication_type: vp.publication_type || 'article',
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
    // The database's CHECK limits reading_state to these three.
    reading_state: (vp.reading_state as Publication['reading_state'] | undefined) || 'unread',
    important: vp.important ?? false,
    created_at: vp.created_at,
    updated_at: vp.updated_at,
    original_publication_id: vp.original_publication_id,
    section_id: vp.section_id ?? null,
    section_position: vp.section_position ?? 0,
    featured: vp.featured ?? false,
    featured_note: vp.featured_note ?? null,
    // Absent from a partial payload stays absent (see above), like the other columns it may omit.
    detached_at: vp.detached_at,
  };
  return publication as Publication;
}
