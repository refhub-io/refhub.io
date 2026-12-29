import { act, render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { InboxItemCard } from './InboxItemCard';
import type { InboxItem, Vault } from '@/types/database';

const item: InboxItem = {
  id: 'item-1', user_id: 'user-1', status: 'pending', source_type: 'doi', source_ref: '10.1/x',
  parsed_fields: { title: 'Some Paper', authors: ['A. Uthor'], year: 2020 },
  suggested_vault_id: null, suggested_tag_ids: null, duplicate_of_publication_id: null,
  filed_publication_id: null, duplicate_of_vault_publication_id: null, filed_vault_publication_id: null, sort_order: 0,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
};

const vault: Vault = {
  id: 'vault-1', user_id: 'user-1', name: 'My Vault', description: '', color: '#000',
  category: 'research', abstract: '', visibility: 'private', public_slug: null,
  bibbi_allowed: false, archived_at: null, created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
};

describe('InboxItemCard', () => {
  it('shows the duplicate banner and merge button only when a duplicate was detected', () => {
    const onMerge = vi.fn();
    render(
      <InboxItemCard
        item={item} duplicatePublicationTitle="Existing Paper" vaults={[vault]} tags={[]}
        selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={() => {}} onReject={() => {}} onMerge={onMerge} onPostpone={() => {}} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    expect(screen.getByText(/existing paper/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /merge/i }));
    expect(onMerge).toHaveBeenCalled();
  });

  it('shows the banner and a disabled merge at once for a known duplicate, before its title loads (no layout shift)', () => {
    render(
      <InboxItemCard
        item={{ ...item, duplicate_of_publication_id: 'pub-9' }} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
        selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={() => {}} onReject={() => {}} onMerge={() => {}} onPostpone={() => {}} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    expect(screen.getByText('duplicate_detected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /merge/i })).toBeDisabled();
  });

  it('shows the banner at once for a duplicate that is a vault copy with no library record', () => {
    render(
      <InboxItemCard
        item={{ ...item, duplicate_of_vault_publication_id: 'copy-9' }} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
        selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={() => {}} onReject={() => {}} onMerge={() => {}} onPostpone={() => {}} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    expect(screen.getByText('duplicate_detected')).toBeInTheDocument();
  });

  it('keeps the selected-tags row in place with no tags, so suggested tags arriving later move nothing', () => {
    render(
      <InboxItemCard
        item={item} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
        selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={() => {}} onReject={() => {}} onMerge={() => {}} onPostpone={() => {}} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    expect(screen.getByText('// no_tags_selected')).toBeInTheDocument();
  });

  it('hides the merge button when no duplicate was detected', () => {
    render(
      <InboxItemCard
        item={item} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
        selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={() => {}} onReject={() => {}} onMerge={() => {}} onPostpone={() => {}} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    expect(screen.queryByRole('button', { name: /merge/i })).not.toBeInTheDocument();
  });

  it('calls onAccept/onReject/onPostpone', () => {
    const onAccept = vi.fn(); const onReject = vi.fn(); const onPostpone = vi.fn();
    render(
      <InboxItemCard
        item={item} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
        selectedVaultId="vault-1" selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
        onAccept={onAccept} onReject={onReject} onMerge={() => {}} onPostpone={onPostpone} focused={false}
        abstractOpen={false} onToggleAbstract={() => {}} onFetchAbstract={async () => null}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /accept/i }));
    fireEvent.click(screen.getByRole('button', { name: /reject/i }));
    fireEvent.click(screen.getByRole('button', { name: /postpone/i }));
    expect(onAccept).toHaveBeenCalled();
    expect(onReject).toHaveBeenCalled();
    expect(onPostpone).toHaveBeenCalled();
  });

  // Check a paper before filing it (#551): its DOI, and its abstract (fetched when the item has none).
  describe('context: doi and abstract', () => {
    const renderCard = (over: Partial<InboxItem> = {}, props: Record<string, unknown> = {}) => {
      const onToggleAbstract = vi.fn();
      const onFetchAbstract = vi.fn();
      render(
        <InboxItemCard
          item={{ ...item, ...over }} duplicatePublicationTitle={null} vaults={[vault]} tags={[]}
          selectedVaultId={null} selectedTagIds={[]} onVaultChange={() => {}} onTagsChange={() => {}}
          onAccept={() => {}} onReject={() => {}} onMerge={() => {}} onPostpone={() => {}} focused={false}
          abstractOpen={false} onToggleAbstract={onToggleAbstract} onFetchAbstract={onFetchAbstract} {...props}
        />,
      );
      return { onToggleAbstract, onFetchAbstract };
    };

    it('links the DOI on doi.org, in a new tab', () => {
      renderCard({ parsed_fields: { title: 'Some Paper', doi: 'https://doi.org/10.1056/NEJMoa2034577' } });
      const link = screen.getByRole('link', { name: /doi/ });
      expect(link).toHaveAttribute('href', 'https://doi.org/10.1056/NEJMoa2034577');
      expect(link).toHaveAttribute('target', '_blank');
      expect(link.getAttribute('rel')).toMatch(/noopener/);
    });

    it('shows two lines of the abstract, and the whole when opened', () => {
      const abstract = 'We present a paper. '.repeat(20);
      const { onToggleAbstract } = renderCard({ parsed_fields: { title: 'Some Paper', abstract } });
      const text = screen.getByTestId('inbox-abstract-item-1');
      expect(text.className).toMatch(/line-clamp-2/);
      fireEvent.click(screen.getByRole('button', { name: /show abstract/ }));
      expect(onToggleAbstract).toHaveBeenCalled();
    });

    it('opened, the abstract is whole and the button hides it', () => {
      renderCard({ parsed_fields: { title: 'Some Paper', abstract: 'Whole text.' } }, { abstractOpen: true });
      expect(screen.getByTestId('inbox-abstract-item-1').className).not.toMatch(/line-clamp/);
      expect(screen.getByRole('button', { name: /hide/ })).toHaveAttribute('aria-expanded', 'true');
    });

    it('with a DOI and no abstract: fetch abstract, once', async () => {
      let resolve: (v: string | null) => void = () => {};
      const { onFetchAbstract } = renderCard({}, { onFetchAbstract: vi.fn(() => new Promise<string | null>((r) => { resolve = r; })) });
      fireEvent.click(screen.getByRole('button', { name: /fetch abstract/ }));
      expect(screen.getByRole('button', { name: /fetching/ })).toBeDisabled();
      await act(async () => { resolve(null); });
      expect(screen.getByText('// no abstract found')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /fetch abstract/ })).toBeNull();
      void onFetchAbstract;
    });

    it('without a DOI or an abstract: says so, nothing to fetch', () => {
      renderCard({ source_type: 'manual', source_ref: undefined, parsed_fields: { title: 'Typed in' } });
      expect(screen.getByText('// no abstract')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /doi/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /fetch abstract/ })).toBeNull();
    });
  });
});
