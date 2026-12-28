import { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { KeyboardProvider, useKeyboardContext } from '@/contexts/KeyboardContext';
import { useHotkeys } from '@/hooks/useKeyboardNavigation';
import type { HelpTab } from '@/lib/helpTabs';
import HelpCenter from './HelpCenter';

beforeAll(() => {
  if (!('ResizeObserver' in globalThis)) globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  if (!('IntersectionObserver' in globalThis)) {
    globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } root = null; rootMargin = ''; thresholds = []; } as unknown as typeof IntersectionObserver;
  }
  Element.prototype.scrollIntoView = vi.fn();
});

const moved = vi.fn();
function Harness({ tab, section }: { tab?: HelpTab; section?: string }) {
  const { openHelpOverlay } = useKeyboardContext();
  useHotkeys('global', [{ combo: 'j', description: 'test move', handler: () => { moved(); return true; } }]);
  useEffect(() => { openHelpOverlay(tab, section); }, [openHelpOverlay, tab, section]);
  return <HelpCenter />;
}
const open = async (tab?: HelpTab, section?: string) => {
  await act(async () => {
    render(<MemoryRouter><KeyboardProvider><Harness tab={tab} section={section} /></KeyboardProvider></MemoryRouter>);
  });
};

describe('HelpCenter', () => {
  it('opens on home, with bibbi and the search box', async () => {
    await open();
    expect(screen.getByRole('tab', { name: /home/ })).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('heading', { name: /how_can_we_help/ })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'search help' })).toBeInTheDocument();
  });

  it('a search lists answers from every tab, and choosing one opens it in its tab', async () => {
    await open();
    fireEvent.change(screen.getByRole('combobox', { name: 'search help' }), { target: { value: 'share a vault' } });
    const first = screen.getAllByRole('option')[0];
    expect(first).toHaveTextContent('how do i share a vault?');
    fireEvent.click(first);
    await waitFor(() => expect(screen.getByRole('tab', { name: /faq/ })).toHaveAttribute('data-state', 'active'));
    expect(screen.getByRole('button', { name: 'how do i share a vault?' })).toHaveAttribute('aria-expanded', 'true');
  });

  it("typing in the search box doesn't trigger the app's shortcuts", async () => {
    await open();
    const box = screen.getByRole('combobox', { name: 'search help' });
    box.focus();
    fireEvent.keyDown(box, { key: 'j' });
    expect(moved).not.toHaveBeenCalled();
  });

  it('opens at a named faq question', async () => {
    await open('faq', 'how-do-i-share-a-vault');
    expect(screen.getByRole('button', { name: 'how do i share a vault?' })).toHaveAttribute('aria-expanded', 'true');
  });

  it("the guide tab lists its sections, and links sections to their step-by-step guide", async () => {
    await open('guide');
    const contents = await screen.findByRole('navigation', { name: 'contents' });
    expect(within(contents).getByRole('link', { name: 'sharing and access' })).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('a[href="/guides/sharing"]')).not.toBeNull());
  });

  it('no contents list for the resources tab', async () => {
    await open('resources');
    expect(screen.queryByRole('navigation', { name: 'contents' })).toBeNull();
  });

  it('the guides tab lists the step-by-step guides', async () => {
    await open('guides');
    expect(screen.getAllByRole('link').some((a) => a.getAttribute('href') === '/guides/first-vault')).toBe(true);
  });
});
