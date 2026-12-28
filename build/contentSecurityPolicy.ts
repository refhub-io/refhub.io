// refhub's content security policy, added to the production build's index.html as a meta tag (the
// site is static on GitHub Pages, which can't send headers). It tells the browser where the page may
// load scripts from and talk to, so injected markup can't run a script or send data elsewhere.
// The dev server gets none: its hot reload runs inline scripts.
//
// Every outside address the app reaches must be here, or that feature breaks in production:
// - Supabase (its address and realtime socket) and the API: from the build's environment;
// - the QR generator; Google Drive uploads, which go from the browser straight to Google (the API
//   only opens the upload session); GoatCounter analytics; Google Fonts.
// Images may come from any https address (avatars, link previews), never scripts.
import { createHash } from 'node:crypto';

export interface PolicyOrigins {
  supabaseUrl?: string;
  apiUrl?: string;
}

const origin = (url?: string) => {
  if (!url?.trim()) return null;
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
};

/** The policy itself: `inlineScriptHashes` are the `'sha256-…'` sources of index.html's inline scripts. */
export function contentSecurityPolicy({ supabaseUrl, apiUrl, inlineScriptHashes }: PolicyOrigins & { inlineScriptHashes: string[] }): string {
  const supabase = origin(supabaseUrl);
  const api = origin(apiUrl);
  const socket = supabase?.replace(/^http/, 'ws');
  const connect = ["'self'", supabase, socket, api, 'https://refhub-qr.netlify.app', 'https://www.googleapis.com', 'https://refhub.goatcounter.com', 'https://gc.zgo.at'];
  const directives: Record<string, (string | null | undefined)[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", ...inlineScriptHashes, 'https://gc.zgo.at'],
    // Components set inline styles and some libraries add <style> tags; styles can't run code.
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:'],
    'connect-src': connect,
    'worker-src': ["'self'", 'blob:'],
    'frame-src': ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${[...new Set(sources.filter(Boolean))].join(' ')}`)
    .join('; ');
}

/** index.html with the policy as its first tag after the charset, every inline script allowed by its hash. */
export function withContentSecurityPolicy(html: string, origins: PolicyOrigins): string {
  const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`);
  const meta = `<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy({ ...origins, inlineScriptHashes: hashes })}">`;
  return html.replace(/(<meta charset="[^"]*"\s*\/?>)/i, `$1\n    ${meta}`);
}
