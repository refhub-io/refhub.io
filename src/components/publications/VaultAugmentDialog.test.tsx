import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Publication, PublicationRelation } from '@/types/database';
import type { SSPaper } from '@/lib/semanticScholar';

const ss = (paperId: string, title: string, doi: string): SSPaper => ({
  paperId, title, authors: [{ name: 'Ada Lovelace' }], year: 2020, venue: null, citationCount: null, externalIds: { DOI: doi }, abstract: null, url: null, openAccessPdfUrl: null,
});

vi.mock('@/lib/semanticScholar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/semanticScholar')>();
  return {
    ...actual,
    lookupPaperByDOI: vi.fn(async () => 'ss-seed'),
    getRecommendations: vi.fn(async () => [ss('ss-new', 'Discovered Paper', '10.1/new')]),
    // The discovered paper cites two vault papers; one of those pairs is already related.
    getReferences: vi.fn(async (id: string) => (id === 'ss-new' ? [ss('ss-a', 'Stress Majorization for Graph Layout', '10.1/a'), ss('ss-b', 'Edge Bundling in Node-Link Diagrams', '10.1/b')] : [])),
    getCitations: vi.fn(async () => []),
  };
});

import { getRecommendations, lookupPaperByDOI } from '@/lib/semanticScholar';
import { VaultAugmentDialog } from './VaultAugmentDialog';

const pub = (id: string, title: string, doi: string) => ({ id, title, doi, authors: ['Ada Lovelace'], year: 2020 }) as Publication;
const seed = pub('seed', 'Seed Paper', '10.1/seed');
const vaultPublications = [seed, pub('a', 'Stress Majorization for Graph Layout', '10.1/a'), pub('b', 'Edge Bundling in Node-Link Diagrams', '10.1/b')];
const rel = (from: string, to: string) => ({ id: `${from}-${to}`, publication_id: from, related_publication_id: to, relation_type: 'cites', created_at: '', created_by: 'u1' }) as PublicationRelation;

describe('VaultAugmentDialog relationship suggestions (#309)', () => {
  it('suggests relations for an added paper to vault papers it cites, skipping existing ones, and approves them', async () => {
    const onAddPaper = vi.fn(async () => ({ id: 'new-copy', title: 'Discovered Paper' }));
    const onApproveSuggestion = vi.fn(async () => true);
    render(
      <VaultAugmentDialog
        open
        onOpenChange={() => {}}
        publications={[seed]}
        vaultPublications={vaultPublications}
        relations={[rel('new-copy', 'b')]}
        onAddPaper={onAddPaper}
        onApproveSuggestion={onApproveSuggestion}
      />,
    );
    const add = await screen.findByRole('button', { name: /add/i }, { timeout: 4000 });
    fireEvent.click(add);
    expect(await screen.findByText('// relationship_suggestions (1)', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText('Stress Majorization for Graph Layout')).toBeInTheDocument();
    expect(screen.queryByText('Edge Bundling in Node-Link Diagrams')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'approve' }));
    await waitFor(() => expect(onApproveSuggestion).toHaveBeenCalledWith(expect.objectContaining({ sourcePublicationId: 'new-copy', targetPublicationId: 'a' })));
    await waitFor(() => expect(screen.queryByText('// relationship_suggestions (1)')).not.toBeInTheDocument());
  });

  it('shows no suggestions without an approve handler (a viewer)', async () => {
    render(<VaultAugmentDialog open onOpenChange={() => {}} publications={[seed]} vaultPublications={vaultPublications} onAddPaper={async () => ({ id: 'n', title: 'D' })} />);
    fireEvent.click(await screen.findByRole('button', { name: /add/i }, { timeout: 4000 }));
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.queryByText(/relationship_suggestions/)).not.toBeInTheDocument();
  });
});

describe('VaultAugmentDialog with many seed papers (#435)', () => {
  const seeds = Array.from({ length: 18 }, (_, i) => pub(`seed-${i}`, `Seed Number ${i}`, `10.1/seed-${i}`));
  const renderMany = () => render(
    <VaultAugmentDialog open onOpenChange={() => {}} publications={seeds} vaultPublications={seeds} onAddPaper={async () => {}} />,
  );
  beforeEach(() => {
    vi.mocked(getRecommendations).mockClear();
    vi.mocked(lookupPaperByDOI).mockImplementation(async (doi: string) => `ss-${doi}`);
  });

  it('covers every seed, in batches, and merges what they return', async () => {
    vi.mocked(getRecommendations).mockImplementation(async (ids: string[]) => [
      ss(`rec-${ids[0]}`, `Found From ${ids[0]}`, `10.2/${ids[0]}`),
      ss('rec-shared', 'Found By Every Batch', '10.2/shared'),
    ]);
    renderMany();
    expect(await screen.findByText('Found By Every Batch', {}, { timeout: 14_000 })).toBeInTheDocument();
    const batches = vi.mocked(getRecommendations).mock.calls.map(([ids]) => ids);
    expect(batches.map((ids) => ids.length)).toEqual([5, 5, 5, 3]);
    expect(new Set(batches.flat()).size).toBe(18);
    expect(screen.getAllByText(/^Found From /)).toHaveLength(4);
  }, 20_000);

  it('keeps the other batches\' papers and names the failed seeds when one batch fails', async () => {
    vi.mocked(getRecommendations).mockImplementation(async (ids: string[]) => {
      if (ids.includes('ss-10.1/seed-0')) throw new Error('boom');
      return [ss('rec-ok', 'From A Good Batch', '10.2/ok')];
    });
    renderMany();
    expect(await screen.findByText('From A Good Batch', {}, { timeout: 14_000 })).toBeInTheDocument();
    expect(screen.getByText(/^5 seeds failed\./)).toBeInTheDocument();
  }, 20_000);

  it.each([
    ['some', 'semantic_scholar_partial_failure', (ids: string[]) => ids.includes('ss-10.1/seed-0')],
    ['all', 'semantic_scholar_request_failed', () => true],
  ])('heads the error by whether %s batches failed', async (_, heading, fails) => {
    vi.mocked(getRecommendations).mockImplementation(async (ids: string[]) => {
      if (fails(ids)) throw new Error('boom');
      return [ss('rec-ok', 'From A Good Batch', '10.2/ok')];
    });
    renderMany();
    expect(await screen.findByText(heading, {}, { timeout: 14_000 })).toBeInTheDocument();
  }, 20_000);
});
