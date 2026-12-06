import { describe, expect, it, vi } from 'vitest';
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
    getRecommendationsForSet: vi.fn(async () => [ss('ss-new', 'Discovered Paper', '10.1/new')]),
    // The discovered paper cites two vault papers; one of those pairs is already related.
    getReferences: vi.fn(async (id: string) => (id === 'ss-new' ? [ss('ss-a', 'Stress Majorization for Graph Layout', '10.1/a'), ss('ss-b', 'Edge Bundling in Node-Link Diagrams', '10.1/b')] : [])),
    getCitations: vi.fn(async () => []),
  };
});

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
