// An inbox item's DOI and its doi.org link, so a paper can be checked before it's filed (#551).
import { stripDoiPrefix } from '@/lib/dupeDetection';
import { getValidHttpUrl } from '@/lib/safeUrl';
import type { InboxItem } from '@/types/database';

const DOI_PATTERN = /^10\.\d+\/.+$/;

/** The item's DOI: its own, else what a DOI capture kept in source_ref; null without one. */
export function inboxItemDoi(item: Pick<InboxItem, 'parsed_fields' | 'source_ref'>): string | null {
  for (const candidate of [item.parsed_fields?.doi, item.source_ref]) {
    const doi = stripDoiPrefix(candidate);
    if (DOI_PATTERN.test(doi)) return doi;
  }
  return null;
}

/** The DOI's doi.org link, through the same check as every outside link; null for anything else. */
export function doiHref(doi: string | null | undefined): string | null {
  const value = doi?.trim() ?? '';
  if (!DOI_PATTERN.test(value)) return null;
  return getValidHttpUrl(`https://doi.org/${encodeURI(value)}`);
}
