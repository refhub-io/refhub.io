import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deployedVersionIfNewer, watchForNewVersion } from './versionCheck';

const respond = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('deployedVersionIfNewer', () => {
  it("returns the deployed version when it differs from this page's", async () => {
    const fetchImpl = respond({ version: '3.22.0' });
    expect(await deployedVersionIfNewer('3.21.3', fetchImpl)).toBe('3.22.0');
    expect(fetchImpl).toHaveBeenCalledWith(expect.stringMatching(/^\/version\.json\?/), expect.objectContaining({ cache: 'no-store' }));
  });

  it('returns null when it is the same version', async () => {
    expect(await deployedVersionIfNewer('3.21.3', respond({ version: '3.21.3' }))).toBeNull();
  });

  it('returns null, quietly, when the file is missing, broken or the request fails', async () => {
    expect(await deployedVersionIfNewer('3.21.3', respond({}, false))).toBeNull();
    expect(await deployedVersionIfNewer('3.21.3', respond({ nope: 1 }))).toBeNull();
    expect(await deployedVersionIfNewer('3.21.3', vi.fn(async () => { throw new Error('offline'); }))).toBeNull();
  });
});

describe('watchForNewVersion', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('checks every 30 minutes and when the tab comes back into view; reports a new version once, then stops', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ version: '3.21.3' }) })
      .mockResolvedValue({ ok: true, json: async () => ({ version: '3.22.0' }) });
    const onNew = vi.fn();
    const stop = watchForNewVersion('3.21.3', onNew, { fetchImpl });

    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onNew).not.toHaveBeenCalled();

    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onNew).toHaveBeenCalledWith('3.22.0');

    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stops checking when stopped', async () => {
    const fetchImpl = respond({ version: '3.22.0' });
    const stop = watchForNewVersion('3.21.3', vi.fn(), { fetchImpl });
    stop();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
