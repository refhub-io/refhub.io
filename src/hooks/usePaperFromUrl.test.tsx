import { StrictMode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { Publication } from '@/types/database';
import { usePaperFromUrl } from './usePaperFromUrl';

const pub = (id: string) => ({ id, title: `paper ${id}` }) as Publication;
const wrapper = (url: string) => ({ children }: { children: React.ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>;

function useWithLocation(args: Parameters<typeof usePaperFromUrl>[0]) {
  usePaperFromUrl(args);
  return useLocation();
}

describe('usePaperFromUrl', () => {
  it('opens the paper named by ?paper= once the vault is ready, then drops the parameter', async () => {
    const open = vi.fn();
    const ensureWholeVault = vi.fn();
    const { result, rerender } = renderHook((props: { ready: boolean }) => useWithLocation({ ready: props.ready, publications: [pub('a'), pub('b')], ensureWholeVault, open }), { wrapper: wrapper('/vault/v1?paper=b&x=1'), initialProps: { ready: false } });
    expect(open).not.toHaveBeenCalled();
    rerender({ ready: true });
    await waitFor(() => expect(open).toHaveBeenCalledWith(pub('b')));
    expect(ensureWholeVault).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.search).toBe('?x=1'));
  });

  it('looks in the whole vault when the paper is not on the loaded page', async () => {
    const open = vi.fn();
    const ensureWholeVault = vi.fn().mockResolvedValue({ publications: [pub('a'), pub('far')] });
    renderHook(() => useWithLocation({ ready: true, publications: [pub('a')], ensureWholeVault, open }), { wrapper: wrapper('/vault/v1?paper=far') });
    await waitFor(() => expect(open).toHaveBeenCalledWith(pub('far')));
  });

  it('opens nothing for a paper that is not in the vault, and still drops the parameter', async () => {
    const open = vi.fn();
    const ensureWholeVault = vi.fn().mockResolvedValue({ publications: [] });
    const { result } = renderHook(() => useWithLocation({ ready: true, publications: [], ensureWholeVault, open }), { wrapper: wrapper('/vault/v1?paper=gone') });
    await waitFor(() => expect(result.current.search).toBe(''));
    expect(open).not.toHaveBeenCalled();
  });

  it('still opens the paper under StrictMode, where effects run twice', async () => {
    const open = vi.fn();
    const ensureWholeVault = vi.fn().mockResolvedValue({ publications: [pub('far')] });
    const strict = ({ children }: { children: React.ReactNode }) => <StrictMode><MemoryRouter initialEntries={['/vault/v1?paper=far']}>{children}</MemoryRouter></StrictMode>;
    renderHook(() => useWithLocation({ ready: true, publications: [], ensureWholeVault, open }), { wrapper: strict });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
  });
});
