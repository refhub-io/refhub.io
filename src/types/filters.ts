// Smart-collection and view filters: data types only, shared by the filter UI, saved views and
// smart collections.

export type FilterField = 
  | 'title' 
  | 'authors' 
  | 'year' 
  | 'journal' 
  | 'tags' 
  | 'vault' 
  | 'doi' 
  | 'notes'
  | 'publication_type'
  | 'reading_state'
  | 'important'
  /** the_library's scope (value mine | shared): the database marks each entry as the caller's or not. Not offered in the filter builder. */
  | 'owner';

export type FilterOperator = 
  | 'contains' 
  | 'not_contains' 
  | 'equals' 
  | 'not_equals' 
  | 'is_empty' 
  | 'is_not_empty'
  | 'greater_than'
  | 'less_than';

export interface PublicationFilter {
  id: string;
  field: FilterField;
  operator: FilterOperator;
  value: string;
}
