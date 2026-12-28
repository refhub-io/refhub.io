import { describe, expect, it, vi } from 'vitest';
import { versionFilePlugin } from './versionFile';

describe('versionFilePlugin', () => {
  it('writes version.json with the build\'s version, in builds only', () => {
    const plugin = versionFilePlugin('3.22.0');
    expect(plugin.apply).toBe('build');
    const emitFile = vi.fn();
    (plugin.generateBundle as unknown as (this: { emitFile: typeof emitFile }) => void).call({ emitFile });
    expect(emitFile).toHaveBeenCalledWith({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: '3.22.0' }) });
  });
});
