import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const { fetchGoogleDriveStatus } = vi.hoisted(() => ({ fetchGoogleDriveStatus: vi.fn() }));
vi.mock('@/lib/googleDrive', () => ({ fetchGoogleDriveStatus }));

import { useGoogleDriveStatus } from './useGoogleDriveStatus';

const status = (linked: boolean, folderStatus: string) => ({ linked, folderStatus });

beforeEach(() => { fetchGoogleDriveStatus.mockReset(); });

describe('useGoogleDriveStatus', () => {
  it('is ready once Drive is linked and its folder is ready', async () => {
    fetchGoogleDriveStatus.mockResolvedValue(status(true, 'ready'));
    const { result } = renderHook(() => useGoogleDriveStatus(true, 'token'));
    expect(result.current.setupHint).toBe('checking Google Drive setup...');
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.setupHint).toBe('');
    expect(fetchGoogleDriveStatus).toHaveBeenCalledWith('token');
  });

  it('says what to set up when it is not ready', async () => {
    fetchGoogleDriveStatus.mockResolvedValue(status(false, 'unlinked'));
    const unlinked = renderHook(() => useGoogleDriveStatus(true, 'token'));
    await waitFor(() => expect(unlinked.result.current.setupHint).toMatch(/^connect Google Drive/));

    fetchGoogleDriveStatus.mockResolvedValue(status(true, 'pending_creation'));
    const noFolder = renderHook(() => useGoogleDriveStatus(true, 'token'));
    await waitFor(() => expect(noFolder.result.current.setupHint).toMatch(/^prepare the refhub Drive folder/));
  });

  it('says to reconnect when the check fails', async () => {
    fetchGoogleDriveStatus.mockImplementation(() => Promise.reject(new Error('network')));
    const failed = renderHook(() => useGoogleDriveStatus(true, 'token'));
    await waitFor(() => expect(failed.result.current.setupHint).toMatch(/^could not verify/));
    expect(failed.result.current.ready).toBe(false);
  });

  it('checks nothing while closed or signed out', () => {
    const closed = renderHook(() => useGoogleDriveStatus(false, 'token'));
    const signedOut = renderHook(() => useGoogleDriveStatus(true, undefined));
    expect(fetchGoogleDriveStatus).not.toHaveBeenCalled();
    expect(closed.result.current.ready).toBe(false);
    expect(signedOut.result.current.setupHint).toMatch(/^sign in again/);
  });

  it('checks again each time it is enabled', async () => {
    fetchGoogleDriveStatus.mockResolvedValue(status(true, 'ready'));
    const { result, rerender } = renderHook(({ enabled }) => useGoogleDriveStatus(enabled, 'token'), { initialProps: { enabled: true } });
    await waitFor(() => expect(result.current.ready).toBe(true));
    rerender({ enabled: false });
    expect(result.current.ready).toBe(false);
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(fetchGoogleDriveStatus).toHaveBeenCalledTimes(2);
  });
});
