import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useHelpDeepLink } from './useHelpDeepLink';

const open = vi.fn();
vi.mock('@/contexts/KeyboardContext', () => ({ useKeyboardContext: () => ({ openHelpOverlay: open }) }));

let where = '';
function Probe() { useHelpDeepLink(); const l = useLocation(); where = l.pathname + l.search + l.hash; return null; }
const at = (url: string) => render(<MemoryRouter initialEntries={[url]}><Probe /></MemoryRouter>);

describe('useHelpDeepLink', () => {
  it('?help=faq#question opens the help center there and cleans the address', () => {
    at('/dashboard?help=faq&x=1#how-do-i-share-a-vault');
    expect(open).toHaveBeenLastCalledWith('faq', 'how-do-i-share-a-vault');
    expect(where).toBe('/dashboard?x=1');
  });

  it('an unknown tab opens home', () => {
    at('/codex?help=nope');
    expect(open).toHaveBeenLastCalledWith('home', undefined);
    expect(where).toBe('/codex');
  });

  it('does nothing without ?help', () => {
    open.mockClear();
    at('/codex#top');
    expect(open).not.toHaveBeenCalled();
    expect(where).toBe('/codex#top');
  });
});
