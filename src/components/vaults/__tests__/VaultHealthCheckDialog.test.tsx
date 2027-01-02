import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Publication } from '@/types/database';
import { VaultHealthCheckDialog } from '../VaultHealthCheckDialog';
import { runVaultHealthEnrichment, scanVaultHealth, VaultHealthEnrichmentResult } from '@/lib/vaultHealthCheck';

vi.mock('@/components/profile/ProviderKeyTip', () => ({ ProviderKeyTip: (p: { provider: string; busy?: boolean }) => <p data-testid="key-tip">{`${p.provider}${p.busy ? ' busy' : ''}`}</p> }));
vi.mock('@/lib/vaultHealthCheck', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/vaultHealthCheck')>();
  return {
    ...actual,
    runVaultHealthEnrichment: vi.fn(),
    scanVaultHealth: vi.fn(actual.scanVaultHealth),
  };
});

const mockedRunVaultHealthEnrichment = vi.mocked(runVaultHealthEnrichment);
const mockedScanVaultHealth = vi.mocked(scanVaultHealth);

function makePublication(overrides: Partial<Publication>): Publication {
  return {
    id: 'pub-default',
    user_id: 'u1',
    title: 'Default Title',
    authors: ['Ada Lovelace'],
    year: 2020,
    journal: 'Journal of Testing',
    volume: '12',
    issue: '3',
    pages: '1-10',
    doi: '10.1000/default',
    url: 'https://example.com/default',
    abstract: 'An abstract.',
    pdf_url: 'https://example.com/default.pdf',
    bibtex_key: 'Default2020',
    publication_type: 'article',
    notes: null,
    booktitle: null,
    chapter: null,
    edition: null,
    editor: null,
    howpublished: null,
    institution: null,
    number: null,
    organization: null,
    publisher: null,
    school: null,
    series: null,
    type: null,
    eid: null,
    isbn: null,
    issn: null,
    keywords: ['testing'],
    reading_state: 'unread',
    important: false,
    created_at: '2020-01-01T00:00:00Z',
    updated_at: '2020-01-01T00:00:00Z',
    ...overrides,
  };
}

// A publication missing almost everything -- triggers most field-level issue types.
const brokenPub = makePublication({
  id: 'broken-1',
  title: '',
  authors: [],
  year: null,
  journal: null,
  booktitle: null,
  abstract: null,
  url: null,
  doi: null,
  bibtex_key: null,
  pdf_url: null,
});

// A fully-populated, DOI-bearing publication so enrichment has something eligible to run on.
const healthyPub = makePublication({
  id: 'healthy-1',
  title: 'A Well-Formed Paper About Testing',
  doi: '10.1000/healthy',
  bibtex_key: 'Healthy2021',
});

describe('VaultHealthCheckDialog', () => {
  it('renders the report phase with grouped issue counts matching scanVaultHealth output', async () => {
    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[brokenPub, healthyPub]}
        onApplyDiffs={vi.fn()}
      />,
    );

    // brokenPub triggers exactly one issue of each of these types.
    expect(await screen.findByText('// missing_doi (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_title (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_authors (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_venue (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_year (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_abstract (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_url (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_bibtex_key (1)')).toBeInTheDocument();
    expect(screen.getByText('// missing_pdf (1)')).toBeInTheDocument();

    // healthyPub should not contribute any issues.
    expect(screen.queryByText('// malformed_bibtex_key (1)')).not.toBeInTheDocument();
  });

  it('shows the healthy empty state when scanVaultHealth finds no issues', async () => {
    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={vi.fn()}
      />,
    );

    expect(await screen.findByText('// vault_looks_healthy')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('approval');
  });

  it('while enriching from semantic scholar, the tip to add your own key', async () => {
    mockedRunVaultHealthEnrichment.mockImplementation(() => new Promise(() => {}));
    render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={[healthyPub]} onApplyDiffs={vi.fn()} />);
    expect(screen.queryByTestId('key-tip')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
    expect(await screen.findByTestId('key-tip')).toHaveTextContent(/^semantic_scholar/);
  });

  it('disables run_enrichment when no publication has a DOI', () => {
    const noDoiPub = makePublication({ id: 'no-doi', doi: null, url: 'https://example.com/x' });
    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[noDoiPub]}
        onApplyDiffs={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /^enrich$/i })).toBeDisabled();
  });

  it('calls onApplyDiffs with the correct patch shape once a diff is enriched, checked, and applied', async () => {
    const enrichmentResult: VaultHealthEnrichmentResult = {
      publication: healthyPub,
      diffs: [
        { field: 'title', label: 'title', current: healthyPub.title, incoming: 'An Updated Title' },
      ],
    };
    mockedRunVaultHealthEnrichment.mockResolvedValue({ results: [enrichmentResult], skippedCount: 0 });

    const onApplyDiffs = vi.fn().mockResolvedValue(undefined);

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={onApplyDiffs}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));

    await waitFor(() => {
      expect(screen.getByText('title')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /apply_selected/i }));

    await waitFor(() => {
      expect(onApplyDiffs).toHaveBeenCalledTimes(1);
    });

    expect(onApplyDiffs).toHaveBeenCalledWith([
      { publicationId: 'healthy-1', patch: { title: 'An Updated Title' } },
    ], expect.any(Function));
  });

  it('scopes checkbox selection per publication via composite keys (no cross-publication bleed)', async () => {
    const pubTwo = makePublication({ id: 'healthy-2', title: 'Second Paper', doi: '10.1000/second', bibtex_key: 'Second2021' });
    const results: VaultHealthEnrichmentResult[] = [
      { publication: healthyPub, diffs: [{ field: 'title', label: 'title', current: healthyPub.title, incoming: 'Title A Updated' }] },
      { publication: pubTwo, diffs: [{ field: 'title', label: 'title', current: pubTwo.title, incoming: 'Title B Updated' }] },
    ];
    mockedRunVaultHealthEnrichment.mockResolvedValue({ results, skippedCount: 0 });

    const onApplyDiffs = vi.fn().mockResolvedValue(undefined);

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub, pubTwo]}
        onApplyDiffs={onApplyDiffs}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
    await waitFor(() => {
      // "Second Paper" appears both as the pub-two heading and as the diff's
      // unchanged "current" value, so just assert the heading shows up.
      expect(screen.getByRole('heading', { name: 'Second Paper' })).toBeInTheDocument();
    });

    // Uncheck only the first publication's diff row (each publication has exactly
    // one diff/checkbox here, and results render in the same order as `publications`,
    // so the first checkbox in the DOM belongs to healthyPub).
    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);

    fireEvent.click(screen.getByRole('button', { name: /apply_selected/i }));

    await waitFor(() => {
      expect(onApplyDiffs).toHaveBeenCalledTimes(1);
    });

    // Only pubTwo's diff should remain selected -- unchecking pub one's row must not affect pub two's.
    expect(onApplyDiffs).toHaveBeenCalledWith([
      { publicationId: 'healthy-2', patch: { title: 'Title B Updated' } },
    ], expect.any(Function));
  });

  it('returns to the review phase (not stuck) if onApplyDiffs rejects', async () => {
    mockedRunVaultHealthEnrichment.mockResolvedValue({
      results: [{ publication: healthyPub, diffs: [{ field: 'title', label: 'title', current: healthyPub.title, incoming: 'Updated' }] }],
      skippedCount: 0,
    });
    const onApplyDiffs = vi.fn().mockRejectedValue(new Error('save failed'));

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={onApplyDiffs}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
    await waitFor(() => {
      expect(screen.getByText('title')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /apply_selected/i }));

    await waitFor(() => {
      expect(onApplyDiffs).toHaveBeenCalledTimes(1);
    });

    // Still on the review phase (diff row still visible), and apply is re-enabled for retry.
    expect(screen.getByText('title')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /apply_selected/i })).toBeEnabled();
  });

  it('surfaces failed lookups instead of silently reporting "no changes found"', async () => {
    mockedRunVaultHealthEnrichment.mockResolvedValue({
      results: [{ publication: healthyPub, diffs: [], error: 'Semantic Scholar is rate limiting requests. Try again shortly.' }],
      skippedCount: 0,
    });

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));

    await waitFor(() => {
      expect(screen.getByText('// 1_lookups_failed')).toBeInTheDocument();
    });

    // The first failure's message is shown so a rate limit / outage is diagnosable.
    expect(
      screen.getByText('Semantic Scholar is rate limiting requests. Try again shortly.'),
    ).toBeInTheDocument();
    // The empty-diff state still renders alongside it, but it is no longer the only signal.
    expect(screen.getByText('// no_metadata_changes_found')).toBeInTheDocument();
    expect((document.querySelector('[data-bibbi-reaction]')?.getAttribute('data-bibbi-reaction') ?? null)).toBe('approval');
  });

  it('counts every failed lookup and shows only the first error message', async () => {
    const pubTwo = makePublication({ id: 'healthy-2', doi: '10.1000/second', bibtex_key: 'Second2021' });
    const pubThree = makePublication({ id: 'healthy-3', doi: '10.1000/third', bibtex_key: 'Third2021' });
    mockedRunVaultHealthEnrichment.mockResolvedValue({
      results: [
        { publication: healthyPub, diffs: [], error: 'first failure' },
        { publication: pubTwo, diffs: [{ field: 'title', label: 'title', current: pubTwo.title, incoming: 'Updated' }] },
        { publication: pubThree, diffs: [], error: 'second failure' },
      ],
      skippedCount: 0,
    });

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub, pubTwo, pubThree]}
        onApplyDiffs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));

    await waitFor(() => {
      expect(screen.getByText('// 2_lookups_failed')).toBeInTheDocument();
    });

    expect(screen.getByText('first failure')).toBeInTheDocument();
    expect(screen.queryByText('second failure')).not.toBeInTheDocument();
    // Failures are reported without hiding the diffs that did come back.
    expect(screen.getByRole('button', { name: /apply_selected \(1\)/i })).toBeInTheDocument();
  });

  it('does not render a failure banner when every lookup succeeded', async () => {
    mockedRunVaultHealthEnrichment.mockResolvedValue({ results: [{ publication: healthyPub, diffs: [] }], skippedCount: 0 });

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));

    await waitFor(() => {
      expect(screen.getByText('// no_metadata_changes_found')).toBeInTheDocument();
    });
    expect(screen.queryByText(/_lookups_failed/)).not.toBeInTheDocument();
  });

  it('keeps apply disabled when disabled=true regardless of phase, even with checked diffs', async () => {
    mockedRunVaultHealthEnrichment.mockResolvedValue({
      results: [{ publication: healthyPub, diffs: [{ field: 'title', label: 'title', current: healthyPub.title, incoming: 'Updated' }] }],
      skippedCount: 0,
    });

    render(
      <VaultHealthCheckDialog
        open
        onOpenChange={() => {}}
        publications={[healthyPub]}
        onApplyDiffs={vi.fn()}
        disabled
      />,
    );

    // Report phase: no apply button is present yet, but run_enrichment is still allowed to run.
    expect(screen.queryByRole('button', { name: /apply_selected/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));

    await waitFor(() => {
      expect(screen.getByText('title')).toBeInTheDocument();
    });

    expect(screen.getByRole('button', { name: /apply_selected/i })).toBeDisabled();
  });

  describe('at scale (a 900-paper vault)', () => {
    // jsdom has no layout: give every element a size (what the virtualizer reads), so the
    // virtualized lists render the rows that fit in view.
    const withLayout = () => {
      const spies = (['clientHeight', 'clientWidth', 'offsetHeight', 'offsetWidth'] as const).map((prop) =>
        vi.spyOn(HTMLElement.prototype, prop, 'get').mockReturnValue(prop === 'clientHeight' ? 600 : prop.endsWith('Height') ? 40 : 600));
      return { mockRestore: () => spies.forEach((spy) => spy.mockRestore()) };
    };

    const diffFor = (pub: Publication, field = 'title') => ({ field: field as 'title', label: field, current: pub.title, incoming: `${pub.title} (fixed)` });

    it('shows how far the apply has got', async () => {
      const pubs = [healthyPub, makePublication({ id: 'healthy-2', title: 'Second', doi: '10.1000/two' })];
      mockedRunVaultHealthEnrichment.mockResolvedValue({ results: pubs.map((p) => ({ publication: p, diffs: [diffFor(p)] })), skippedCount: 0 });
      let finish: () => void = () => {};
      const onApplyDiffs = vi.fn((_patches: unknown, onProgress?: (done: number, total: number) => void) => {
        onProgress?.(1, 2);
        return new Promise<void>((resolve) => { finish = resolve; });
      });
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={onApplyDiffs} />);
      fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
      await waitFor(() => expect(screen.getByRole('button', { name: /apply_selected \(2\)/i })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /apply_selected/i }));
      await waitFor(() => expect(screen.getByText('applying_1_of_2_papers...')).toBeInTheDocument());
      expect(screen.getByRole('button', { name: 'close' })).toBeDisabled();
      finish();
      await waitFor(() => expect(screen.getByText('// changes_applied')).toBeInTheDocument());
    });

    it('doesn\'t rescan the vault for every batch of papers an apply saves', async () => {
      const pubs = [healthyPub, makePublication({ id: 'healthy-2', title: 'Second', doi: '10.1000/two' })];
      mockedRunVaultHealthEnrichment.mockResolvedValue({ results: pubs.map((p) => ({ publication: p, diffs: [diffFor(p)] })), skippedCount: 0 });
      let finish: () => void = () => {};
      const onApplyDiffs = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
      const { rerender } = render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={onApplyDiffs} />);
      fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
      await waitFor(() => expect(screen.getByRole('button', { name: /apply_selected \(2\)/i })).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: /apply_selected/i }));
      mockedScanVaultHealth.mockClear();
      for (let i = 0; i < 5; i++) {
        rerender(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs.map((p) => ({ ...p, journal: `saved ${i}` }))} onApplyDiffs={onApplyDiffs} />);
      }
      expect(mockedScanVaultHealth).not.toHaveBeenCalled();
      finish();
      await waitFor(() => expect(screen.getByText('// changes_applied')).toBeInTheDocument());
    });

    it('selects all or none in one click', async () => {
      const pubs = [healthyPub, makePublication({ id: 'healthy-2', title: 'Second', doi: '10.1000/two' })];
      mockedRunVaultHealthEnrichment.mockResolvedValue({ results: pubs.map((p) => ({ publication: p, diffs: [diffFor(p)] })), skippedCount: 0 });
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
      await waitFor(() => expect(screen.getByText('2_of_2_selected')).toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: 'none' }));
      expect(screen.getByText('0_of_2_selected')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /apply_selected/i })).toBeDisabled();
      fireEvent.click(screen.getByRole('button', { name: 'all' }));
      expect(screen.getByText('2_of_2_selected')).toBeInTheDocument();
    });

    it('doesn\'t render every row of a long review', async () => {
      const pubs = Array.from({ length: 300 }, (_, i) => makePublication({ id: `p-${i}`, title: `Paper ${i}`, doi: `10.1000/${i}` }));
      mockedRunVaultHealthEnrichment.mockResolvedValue({ results: pubs.map((p) => ({ publication: p, diffs: [diffFor(p)] })), skippedCount: 0 });
      const layout = withLayout();
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: /^enrich$/i }));
      await waitFor(() => expect(screen.getByText('300_of_300_selected')).toBeInTheDocument());
      const rendered = screen.queryAllByRole('checkbox').length;
      layout.mockRestore();
      expect(rendered).toBeGreaterThan(0);
      expect(rendered).toBeLessThan(300);
    });

    it('lists the first 50 papers of an issue, then all on request', async () => {
      const pubs = Array.from({ length: 60 }, (_, i) => makePublication({ id: `p-${i}`, title: `Paper ${i}`, abstract: null }));
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={vi.fn()} />);
      const listed = () => document.querySelectorAll('p[data-issue-type="missing_abstract"]').length - 1; // minus the heading
      fireEvent.click(await screen.findByRole('button', { name: 'show_all (60)' }));
      expect(listed()).toBe(60);
      fireEvent.click(screen.getByRole('button', { name: 'show_less' }));
      expect(listed()).toBe(50);
    });

    it('opens at once, with a scanning indicator, and scans after it has painted', async () => {
      mockedScanVaultHealth.mockClear();
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={[brokenPub, healthyPub]} onApplyDiffs={vi.fn()} />);
      expect(screen.getByText('scanning_2_papers...')).toBeInTheDocument();
      expect(mockedScanVaultHealth).not.toHaveBeenCalled();
      expect(await screen.findByText('// missing_doi (1)')).toBeInTheDocument();
      expect(mockedScanVaultHealth).toHaveBeenCalledTimes(1);
    });

    it('doesn\'t render every row of a long report', async () => {
      // 300 papers missing four fields each: four types of 50 previewed papers, over 200 rows.
      const pubs = Array.from({ length: 300 }, (_, i) => makePublication({ id: `p-${i}`, title: `Paper ${i}`, abstract: null, url: null, doi: null, pdf_url: null }));
      const layout = withLayout();
      render(<VaultHealthCheckDialog open onOpenChange={() => {}} publications={pubs} onApplyDiffs={vi.fn()} />);
      await screen.findByText(/issues found/);
      const rendered = document.querySelectorAll('p[data-issue-type]').length;
      layout.mockRestore();
      expect(rendered).toBeGreaterThan(0);
      expect(rendered).toBeLessThan(200);
    });
  });
});
