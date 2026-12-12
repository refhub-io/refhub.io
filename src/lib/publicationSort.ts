import type { SortField, SortDirection } from '@/types/sorting';

export const SORT_FIELD_OPTIONS: { field: SortField; label: string; defaultDirection: SortDirection }[] = [
  { field: 'created', label: 'recently_added', defaultDirection: 'desc' },
  { field: 'title', label: 'title', defaultDirection: 'asc' },
  { field: 'authors', label: 'authors', defaultDirection: 'asc' },
  { field: 'year', label: 'publication_year', defaultDirection: 'desc' },
  { field: 'journal', label: 'journal', defaultDirection: 'asc' },
  { field: 'type', label: 'type', defaultDirection: 'asc' },
  { field: 'reading_state', label: 'reading_state', defaultDirection: 'asc' },
  { field: 'important', label: 'important', defaultDirection: 'desc' },
];
