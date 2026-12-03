import type { FeedbackSeverity } from '@/hooks/use-toast';

/** A Semantic Scholar sync toast: the same text on the dashboard and the vault page. */
export interface SyncFeedback {
  title: string;
  description: string;
  severity: FeedbackSeverity;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const syncFeedback = {
  needsDoi: (): SyncFeedback => ({
    title: 'Add a DOI before syncing',
    description: 'Semantic Scholar sync uses the paper DOI to find the matching record. Edit this paper, add a DOI, then try again.',
    severity: 'error',
  }),
  noMatch: (): SyncFeedback => ({
    title: 'No Semantic Scholar match found',
    description: 'Semantic Scholar did not return metadata for this DOI. Check the DOI for typos or update the paper manually.',
    severity: 'warning',
  }),
  updatesFound: (count: number): SyncFeedback => ({
    title: `${plural(count, 'Semantic Scholar update')} found`,
    description: 'Review the incoming fields before applying them to this paper.',
    severity: 'info',
  }),
  upToDate: (): SyncFeedback => ({
    title: 'Paper is up to date',
    description: 'Semantic Scholar details match this publication.',
    severity: 'info',
  }),
  checkFailed: (message: string): SyncFeedback => ({
    title: 'Semantic Scholar sync failed',
    description: message,
    severity: 'error',
  }),
  applyFailed: (message?: string): SyncFeedback => ({
    title: 'Could not apply Semantic Scholar updates',
    description: message || 'refhub could not save the selected fields. Keep the sync dialog open, refresh the paper if needed, and try again.',
    severity: 'error',
  }),
  applied: (fieldCount: number): SyncFeedback => ({
    title: 'Semantic Scholar updates applied',
    description: `${plural(fieldCount, 'field')} updated on this paper.`,
    severity: 'success',
  }),
};
