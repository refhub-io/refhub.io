import type { PublicationFilter } from '@/types/filters';
import type { Tables } from '@/integrations/supabase/types';

/**
 * The app's domain types, derived from the generated database types (#267): each is a table's row
 * as `Tables<'…'>` gives it, so a column added, dropped or retyped in a migration shows here (and
 * CI fails until types.ts is regenerated). Only deliberate narrowings are written by hand: text
 * columns the app treats as a fixed set, JSON columns with a known shape, and columns kept out of
 * reach (profiles.email, #276).
 */

/** A paper's reading state: a text column, holding one of these. */
export type ReadingState = 'unread' | 'skimmed' | 'read';

/** A library paper: a row of publications, the user's own record of a paper. */
export type LibraryPaper = Omit<Tables<'publications'>, 'reading_state'> & { reading_state: ReadingState };

/** A vault copy: a row of vault_publications, a paper as one vault holds it. */
export type VaultCopy = Omit<Tables<'vault_publications'>, 'reading_state'> & { reading_state: ReadingState };

/** The fields only a vault copy has, which a paper shown from a vault carries. */
type VaultCopyFields = Pick<VaultCopy, 'original_publication_id' | 'section_id' | 'section_position' | 'featured' | 'featured_note' | 'detached_at'>;

/**
 * A paper as lists and dialogs show it: a library paper, or a vault copy shaped like one
 * (formatVaultPublication: its creator as user_id), carrying the vault-copy fields when it is one.
 */
export type Publication = LibraryPaper & Partial<VaultCopyFields>;

export type Vault = Tables<'vaults'> & {
  /** populated via vault_forks join when attribution is needed */
  forked_from_id?: string | null;
};

export type VaultSection = Tables<'vault_sections'>;

export type VaultStats = Tables<'vault_stats'>;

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

export type Tag = Tables<'tags'>;

/** A saved filter set: its filters column holds PublicationFilter[] as JSON. */
export type SmartCollection = Omit<Tables<'smart_collections'>, 'filters'> & { filters: PublicationFilter[] };

export type PublicationTag = Tables<'publication_tags'>;

/** A profile as the app reads it: email is hidden by column grants (#276), so it's left out. */
export type Profile = Omit<Tables<'profiles'>, 'email'>;

export type VaultShare = Tables<'vault_shares'>;

export type PublicationRelation = Tables<'publication_relations'>;

export type VaultFavorite = Tables<'vault_favorites'>;

export type InboxItemStatus = 'pending' | 'accepted' | 'rejected' | 'merged';
export type InboxSourceType = 'doi' | 'arxiv' | 's2_url' | 'bibtex' | 'pdf' | 'manual';

/** A captured paper waiting to be filed: status and source_type are text columns with these values. */
export type InboxItem = Omit<Tables<'inbox_items'>, 'status' | 'source_type' | 'parsed_fields'> & {
  status: InboxItemStatus;
  source_type: InboxSourceType;
  /** The fields read from the source, as JSON. */
  parsed_fields: Partial<Publication>;
};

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
