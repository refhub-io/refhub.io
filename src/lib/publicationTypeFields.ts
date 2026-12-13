import type { Publication } from '@/types/database';

/** The BibTeX fields that only some publication types have, besides the editor list. */
export type TypeFieldKey =
  | 'publisher' | 'booktitle' | 'series' | 'edition' | 'chapter' | 'school' | 'institution'
  | 'organization' | 'howpublished' | 'type' | 'isbn' | 'issn' | 'eid';

export interface TypeField {
  /** The publication field; 'editor' is a list, edited as comma-separated text. */
  key: TypeFieldKey | 'editor';
  label: string;
  /** Shown after the label, in muted text. */
  hint?: string;
  placeholder: string;
  /** The publication types that have it. */
  types: readonly string[];
  /** Shown side by side with the next half-width field on wider screens. */
  half?: boolean;
}

/** The type-specific fields, in the order the paper forms show them. */
export const TYPE_FIELDS: readonly TypeField[] = [
  { key: 'editor', label: 'editor', hint: '(comma-separated)', placeholder: 'editor_name_1, editor_name_2', types: ['book', 'inbook', 'incollection', 'proceedings'] },
  { key: 'publisher', label: 'publisher', placeholder: 'publisher_name', types: ['book', 'booklet', 'inbook', 'incollection', 'proceedings', 'manual'] },
  { key: 'booktitle', label: 'booktitle', placeholder: 'title_of_book_or_proceedings', types: ['inbook', 'incollection', 'inproceedings', 'conference'] },
  { key: 'series', label: 'series', placeholder: 'series_name', types: ['book', 'inbook', 'incollection', 'proceedings'] },
  { key: 'edition', label: 'edition', placeholder: 'Second, Third, etc.', types: ['book', 'inbook', 'manual'] },
  { key: 'chapter', label: 'chapter', placeholder: '3', types: ['inbook'] },
  { key: 'school', label: 'school', placeholder: 'university_name', types: ['mastersthesis', 'phdthesis'] },
  { key: 'institution', label: 'institution', placeholder: 'institution_name', types: ['techreport'] },
  { key: 'organization', label: 'organization', placeholder: 'organization_name', types: ['manual', 'proceedings'] },
  { key: 'howpublished', label: 'howpublished', placeholder: 'how_it_was_published', types: ['booklet', 'misc'] },
  { key: 'type', label: 'type', hint: '(e.g., PhD_dissertation, Research_Note)', placeholder: 'type_description', types: ['mastersthesis', 'phdthesis', 'techreport'] },
  { key: 'isbn', label: 'isbn', placeholder: '978-3-16-148410-0', types: ['book', 'inbook', 'incollection', 'proceedings', 'manual'] },
  { key: 'issn', label: 'issn', placeholder: '1234-5678', types: ['article'], half: true },
  { key: 'eid', label: 'eid', placeholder: 'electronic_id', types: ['article'], half: true },
];

/** The type-specific fields a publication type has, in form order. */
export function typeFieldsFor(publicationType: Publication['publication_type'] | null | undefined): TypeField[] {
  return TYPE_FIELDS.filter((field) => field.types.includes(publicationType ?? ''));
}
