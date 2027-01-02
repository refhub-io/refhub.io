import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/components/profile/ProviderKeyTip', () => ({ ProviderKeyTip: (p: { provider: string; busy?: boolean }) => <p data-testid="key-tip">{`${p.provider}${p.busy ? ' busy' : ''}`}</p> }));
import { VaultRelationshipsPanel } from './VaultRelationshipsPanel';
import type { RelationshipSuggestion } from '@/lib/relationshipSuggestions';

function makeSuggestion(overrides: Partial<RelationshipSuggestion> = {}): RelationshipSuggestion {
  return {
    sourcePublicationId: 'a', sourceTitle: 'A', targetPublicationId: 'b', targetTitle: 'B',
    discoveredVia: 'references', ...overrides,
  };
}

describe('VaultRelationshipsPanel', () => {
  it('offers the semantic scholar key tip, busy once lookups are rate-limited', () => {
    const props = { suggestions: [], approvingKey: null, canForceRescan: false, lastScanFailedCount: 0, onScan: () => {}, onApprove: () => {}, onDismiss: () => {} };
    const { rerender } = render(<VaultRelationshipsPanel {...props} scanning={false} progress={null} />);
    expect(screen.getByTestId('key-tip')).toHaveTextContent(/^semantic_scholar$/);
    rerender(<VaultRelationshipsPanel {...props} scanning progress={{ total: 10, completed: 4, succeeded: 2, failed: 0, rateLimited: 2 } as never} />);
    expect(screen.getByTestId('key-tip')).toHaveTextContent('semantic_scholar busy');
  });

  it('calls onScan(false) when the scan button is clicked', () => {
    const onScan = vi.fn();
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={onScan} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /scan for relationships/i }));
    expect(onScan).toHaveBeenCalledWith(false);
  });

  it('hides rescan until a scan has actually skipped something', () => {
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={() => {}} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /rescan/i })).not.toBeInTheDocument();
  });

  it('shows rescan and calls onScan(true) when a scan has skipped cached papers', () => {
    const onScan = vi.fn();
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={false} progress={null} approvingKey={null} canForceRescan lastScanFailedCount={0}
        onScan={onScan} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /rescan/i }));
    expect(onScan).toHaveBeenCalledWith(true);
  });

  it('renders suggestions passed in as props', () => {
    render(
      <VaultRelationshipsPanel
        suggestions={[makeSuggestion()]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={() => {}} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText('B')).toBeInTheDocument();
  });

  it('disables the scan button and shows progress while scanning', () => {
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={true} progress={{ completed: 1, total: 4, active: 1, succeeded: 1, failed: 0, rateLimited: 0 }} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={() => {}} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    expect(screen.getByRole('button', { name: /scanning/i })).toBeDisabled();
    expect(screen.getByText('1/4_done')).toBeInTheDocument();
  });

  it('hides rescan_failed when the last scan had no failures', () => {
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={() => {}} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /rescan_failed/i })).not.toBeInTheDocument();
  });

  it('shows rescan_failed with the failed count and calls onScan(false) when clicked', () => {
    const onScan = vi.fn();
    render(
      <VaultRelationshipsPanel
        suggestions={[]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={3}
        onScan={onScan} onApprove={() => {}} onDismiss={() => {}}
      />,
    );
    const button = screen.getByRole('button', { name: /rescan_failed/i });
    expect(button).toHaveTextContent('rescan_failed (3)');
    fireEvent.click(button);
    expect(onScan).toHaveBeenCalledWith(false);
  });

  it('calls onApprove/onDismiss with the suggestion clicked', () => {
    const onApprove = vi.fn();
    const onDismiss = vi.fn();
    const suggestion = makeSuggestion();
    render(
      <VaultRelationshipsPanel
        suggestions={[suggestion]} scanning={false} progress={null} approvingKey={null} canForceRescan={false} lastScanFailedCount={0}
        onScan={() => {}} onApprove={onApprove} onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /approve/i }));
    expect(onApprove).toHaveBeenCalledWith(suggestion);
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(onDismiss).toHaveBeenCalledWith(suggestion);
  });
});
