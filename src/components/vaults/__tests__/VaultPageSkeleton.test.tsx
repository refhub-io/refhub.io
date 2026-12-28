import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VaultPageSkeleton } from '../VaultPageSkeleton';

describe('VaultPageSkeleton', () => {
  it("is the vault page's layout before the vault arrives: the top bar, the list's title and toolbar, then paper cards", () => {
    const { container } = render(<VaultPageSkeleton variant="vault" message="loading_vault" />);
    expect(screen.getByRole('status')).toHaveTextContent('// loading_vault');
    expect(container.querySelector('[data-skeleton-band="top-bar"]')).not.toBeNull();
    expect(container.querySelector('[data-skeleton-band="list-header"]')).not.toBeNull();
    expect(container.querySelector('[data-skeleton-band="search"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-skeleton-card]').length).toBeGreaterThan(0);
    expect(container.querySelector('[data-skeleton-part="description"]')).toBeNull();
  });

  it("the public page's top bar also carries the vault's description line", () => {
    const { container } = render(<VaultPageSkeleton variant="public" message="loading_vault" />);
    expect(container.querySelector('[data-skeleton-band="top-bar"] [data-skeleton-part="description"]')).not.toBeNull();
  });

  it('says it is loading once: the paper cards inside it add no second status', () => {
    render(<VaultPageSkeleton variant="vault" message="loading_vault" />);
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  afterEach(() => localStorage.clear());

  it('in table view (the saved setting), table rows instead of cards', () => {
    localStorage.setItem('refhub-view-settings', JSON.stringify({ viewMode: 'table' }));
    const { container } = render(<VaultPageSkeleton variant="vault" message="loading_vault" />);
    expect(container.querySelectorAll('[data-skeleton-row]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('[data-skeleton-card]').length).toBe(0);
  });
});
