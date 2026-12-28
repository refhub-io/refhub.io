import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, withContentSecurityPolicy } from './contentSecurityPolicy';

const directive = (policy: string, name: string) => policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';

describe('contentSecurityPolicy', () => {
  const policy = contentSecurityPolicy({
    supabaseUrl: 'https://abc.supabase.co',
    apiUrl: 'https://refhub-api.netlify.app/',
    inlineScriptHashes: ["'sha256-AAA='"],
  });

  it('scripts: only refhub itself, the inline scripts by hash, and the analytics script; no eval, no inline', () => {
    const scripts = directive(policy, 'script-src');
    expect(scripts).toContain("'self'");
    expect(scripts).toContain("'sha256-AAA='");
    expect(scripts).toContain('https://gc.zgo.at');
    expect(scripts).not.toContain('unsafe-inline');
    expect(scripts).not.toContain('unsafe-eval');
  });

  it('requests: supabase (and its realtime socket), the api, the qr generator, google drive uploads and analytics', () => {
    const connect = directive(policy, 'connect-src');
    for (const origin of ['https://abc.supabase.co', 'wss://abc.supabase.co', 'https://refhub-api.netlify.app', 'https://refhub-qr.netlify.app', 'https://www.googleapis.com', 'https://refhub.goatcounter.com']) {
      expect(connect).toContain(origin);
    }
    expect(connect).not.toContain('netlify.app/');
  });

  it('no plugins, no frames, no base hijack, forms only to refhub', () => {
    expect(directive(policy, 'object-src')).toBe("object-src 'none'");
    expect(directive(policy, 'frame-src')).toBe("frame-src 'none'");
    expect(directive(policy, 'base-uri')).toBe("base-uri 'self'");
    expect(directive(policy, 'form-action')).toBe("form-action 'self'");
  });

  it('a local build allows the local supabase and api (http and ws)', () => {
    const local = contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:54321', apiUrl: 'http://localhost:8888/', inlineScriptHashes: [] });
    expect(directive(local, 'connect-src')).toContain('http://127.0.0.1:54321');
    expect(directive(local, 'connect-src')).toContain('ws://127.0.0.1:54321');
    expect(directive(local, 'connect-src')).toContain('http://localhost:8888');
  });
});

describe('withContentSecurityPolicy', () => {
  const html = '<html><head><meta charset="UTF-8" />\n<script>\n  var a = 1;\n</script><script type="module" src="/x.js"></script></head><body><script>b()</script></body></html>';
  const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;

  it('adds the policy as the first meta tag after the charset, hashing every inline script exactly', () => {
    const out = withContentSecurityPolicy(html, { supabaseUrl: 'https://abc.supabase.co', apiUrl: '' });
    const meta = out.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    expect(meta).not.toBeNull();
    expect(out.indexOf('Content-Security-Policy')).toBeLessThan(out.indexOf('<script'));
    expect(meta![1]).toContain(sha('\n  var a = 1;\n'));
    expect(meta![1]).toContain(sha('b()'));
  });
});

describe('the build', () => {
  it('adds the policy to the production build only', async () => {
    const { readFileSync } = await import('node:fs');
    const config = readFileSync('vite.config.ts', 'utf8');
    expect(config).toMatch(/apply: "build"/);
    expect(config).toContain('withContentSecurityPolicy(html');
  });
});
