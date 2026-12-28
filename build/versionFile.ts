// Writes version.json next to the app in production builds: {"version": "<package.json version>"}.
// An open tab compares it with its own version (src/lib/versionCheck.ts) to learn that a newer
// build was deployed.
import type { Plugin } from 'vite';

export function versionFilePlugin(version: string): Plugin {
  return {
    name: 'refhub-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) });
    },
  };
}
