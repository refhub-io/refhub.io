import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readFileSync } from "node:fs";
import { componentTagger } from "lovable-tagger";
import { configDefaults } from "vitest/config";
import { withContentSecurityPolicy } from "./build/contentSecurityPolicy";
import { versionFilePlugin } from "./build/versionFile";

const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf-8"),
) as { version: string };

// The content security policy goes into the production build only (build/contentSecurityPolicy.ts):
// the dev server's hot reload runs inline scripts. Supabase's and the API's addresses come from the
// build's environment, so a local build allows the local ones.
function contentSecurityPolicyPlugin(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    name: "refhub-content-security-policy",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html) => withContentSecurityPolicy(html, { supabaseUrl: env.VITE_SUPABASE_URL, apiUrl: env.VITE_API_KEY_MANAGEMENT_BASE_URL }),
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react(), mode === "development" && componentTagger(), contentSecurityPolicyPlugin(mode), versionFilePlugin(version)].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    css: true,
    // jsdom component tests (VaultDialog, PublicationDialog, Inbox, KeyboardHelpOverlay)
    // take 1-2 s alone and several times that when the whole suite runs in parallel, so
    // vitest's 5 s default timed them out intermittently. One suite-wide limit replaces
    // the per-test overrides they used to carry; 15 s still catches a hung test.
    testTimeout: 15_000,
    // Agent worktrees under .claude/ hold stale copies of the test suite.
    exclude: [...configDefaults.exclude, ".claude/**"],
  },
  build: {
    rollupOptions: {
      output: {
        // Chunks under 20 kB merge into the ones that import them: a page came as ~75 files, one per
        // icon or small helper, and each cost phones a round trip before the page could ask for its
        // data (#511; src/lib/buildChunks.test.ts).
        experimentalMinChunkSize: 20_000,
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'supabase': ['@supabase/supabase-js'],
          'ui-components': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-select',
            '@radix-ui/react-tabs',
            '@radix-ui/react-popover',
          ],
          // No chart chunk: recharts is only used by the lazy-loaded timeline, and a named chunk for it
          // also took in small helpers the whole app shares, so every page loaded it (#236).
          'tanstack': ['@tanstack/react-query'],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  base: "/",
}));
