import type { PublicationFilter } from '@/types/filters';

export interface Publication {
  id: string;
  user_id: string;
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
  // Additional BibTeX fields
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
  reading_state: 'unread' | 'skimmed' | 'read';
  important: boolean;
  created_at: string;
  updated_at: string;
  /** Set when this publication is a vault-specific copy of an original */
  original_publication_id?: string | null;
  /** Curated-section fields — only meaningful on vault_publications rows */
  section_id?: string | null;
  section_position?: number;
  featured?: boolean;
  featured_note?: string | null;
  /** When this vault copy was detached from the shared paper it followed (#298); null if never. */
  detached_at?: string | null;
}

export interface Vault {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color: string;
  visibility: 'private' | 'public' | 'protected';
  public_slug: string | null;
  category: string | null;
  abstract: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  /** populated via vault_forks join when attribution is needed */
  forked_from_id?: string | null;
}

export interface VaultSection {
  id: string;
  vault_id: string;
  name: string;
  description: string | null;
  position: number;
  created_at: string;
  updated_at: string;
}

export interface VaultStats {
  id: string;
  vault_id: string;
  view_count: number;
  download_count: number;
  created_at: string;
  updated_at: string;
}


export const VAULT_CATEGORIES = [
  "Mathematics",
  "Computer and Information Sciences",
  "Artificial Intelligence",
  "Data Science",
  "Visualization",
  "Physical Sciences",
  "Chemical Sciences",
  "Earth and Related Environmental Sciences",
  "Biological Sciences",
  "Engineering",
  "Electrical Engineering",
  "Mechanical Engineering",
  "Civil Engineering",
  "Materials Engineering",
  "Medical and Health Sciences",
  "Clinical Medicine",
  "Health Sciences",
  "Agricultural Sciences",
  "Veterinary Sciences",
  "Social Sciences",
  "Psychology",
  "Economics and Business",
  "Education",
  "Sociology",
  "Law",
  "Political Science",
  "Geography",
  "Media and Communications",
  "Humanities",
  "History",
  "Philosophy",
  "Languages and Literature",
  "Arts",
  "Religious Studies"
] as const;

export interface Tag {
  id: string;
  user_id: string;
  name: string;
  color: string;
  parent_id: string | null;
  depth: number;
  created_at: string;
  vault_id?: string | null;
}

export interface SmartCollection {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  color: string | null;
  filters: PublicationFilter[];
  created_at: string;
  updated_at: string;
}

export interface PublicationTag {
  id: string;
  publication_id: string | null;
  vault_publication_id?: string | null;
  tag_id: string;
}

export interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
  username: string | null;
  bio: string | null;
  github_url: string | null;
  linkedin_url: string | null;
  bluesky_url: string | null;
  is_setup: boolean;
  created_at: string;
  updated_at: string;
}

export interface VaultShare {
  id: string;
  vault_id: string;
  shared_with_email: string | null;
  shared_with_user_id: string | null;
  shared_with_name: string | null;
  shared_by: string;
  role: 'viewer' | 'editor' | 'owner' | null;
  created_at: string;
}

export interface PublicationRelation {
  id: string;
  publication_id: string;
  related_publication_id: string;
  relation_type: string;
  created_at: string;
  created_by: string;
}

export interface VaultFavorite {
  id: string;
  vault_id: string;
  user_id: string;
  created_at: string;
}

export type InboxItemStatus = 'pending' | 'accepted' | 'rejected' | 'merged';
export type InboxSourceType = 'doi' | 'arxiv' | 's2_url' | 'bibtex' | 'pdf' | 'manual';

export interface InboxItem {
  id: string;
  user_id: string;
  status: InboxItemStatus;
  source_type: InboxSourceType;
  source_ref: string;
  parsed_fields: Partial<Publication>;
  suggested_vault_id: string | null;
  suggested_tag_ids: string[] | null;
  duplicate_of_publication_id: string | null;
  filed_publication_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// `label` reads from the paper the relation starts at ("A cites B"); `inverseLabel` from the
// other end ("B is cited by A").
export const RELATION_TYPES = [
  { value: 'cites', label: 'Cites', inverseLabel: 'Cited by' },
  { value: 'extends', label: 'Extends', inverseLabel: 'Extended by' },
  { value: 'builds_on', label: 'Builds On', inverseLabel: 'Built on by' },
  { value: 'contradicts', label: 'Contradicts', inverseLabel: 'Contradicted by' },
  { value: 'reviews', label: 'Reviews', inverseLabel: 'Reviewed by' },
  // The column default, and what API/CLI-created relations use when no type is given.
  { value: 'related', label: 'Related', inverseLabel: 'Related' },
] as const;

export type RelationType = typeof RELATION_TYPES[number]['value'];

/**
 * How a relation reads from the paper being looked at: its own label when the relation starts
 * there ("Cites"), the inverse when it ends there ("Cited by"). An unknown type shows as is.
 */
export function relationLabel(type: string, direction: 'outgoing' | 'incoming'): string {
  const known = RELATION_TYPES.find((t) => t.value === type);
  if (!known) return type;
  return direction === 'outgoing' ? known.label : known.inverseLabel;
}

export type PublicationType = 
  | 'article'
  | 'book'
  | 'booklet'
  | 'conference'
  | 'inbook'
  | 'incollection'
  | 'inproceedings'
  | 'manual'
  | 'mastersthesis'
  | 'misc'
  | 'phdthesis'
  | 'proceedings'
  | 'techreport'
  | 'unpublished';

export const PUBLICATION_TYPES: { value: PublicationType; label: string }[] = [
  { value: 'article', label: 'Article' },
  { value: 'book', label: 'Book' },
  { value: 'booklet', label: 'Booklet' },
  { value: 'conference', label: 'Conference' },
  { value: 'inbook', label: 'In Book' },
  { value: 'incollection', label: 'In Collection' },
  { value: 'inproceedings', label: 'In Proceedings' },
  { value: 'manual', label: 'Manual' },
  { value: 'mastersthesis', label: 'Master\'s Thesis' },
  { value: 'misc', label: 'Miscellaneous' },
  { value: 'phdthesis', label: 'PhD Thesis' },
  { value: 'proceedings', label: 'Proceedings' },
  { value: 'techreport', label: 'Technical Report' },
  { value: 'unpublished', label: 'Unpublished' },
];
