// Where the app and the stack are, and a signed-in session for the demo user (test/seed.sh).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function loadEnv(repo) {
  const file = join(repo, '.env.local');
  const fromFile = existsSync(file) ? Object.fromEntries(readFileSync(file, 'utf8').split('\n')
    .map((line) => /^\s*([A-Z_]+)\s*=\s*"?([^"\n]*)"?\s*$/.exec(line)).filter(Boolean).map((m) => [m[1], m[2]])) : {};
  const env = { ...fromFile, ...process.env };
  const seedLogin = /demo login: (\S+) \/ ([^"\n]+)/.exec(readFileSync(join(repo, 'test/seed.sh'), 'utf8')) ?? [];
  const anonKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!anonKey) throw new Error('No VITE_SUPABASE_PUBLISHABLE_KEY: copy test/env.local.example to .env.local, or set it.');
  return {
    app: (env.E2E_APP_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
    supabaseUrl: (env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321').replace(/\/$/, ''),
    apiUrl: (env.VITE_API_URL ?? env.E2E_API_URL ?? 'http://127.0.0.1:8899/api/v1').replace(/\/$/, ''),
    anonKey,
    email: env.DEMO_EMAIL ?? seedLogin[1],
    password: env.DEMO_PASSWORD ?? seedLogin[2]?.trim(),
  };
}

/** Signs the demo user in through Supabase and returns the stored-session value the app reads. */
export async function signIn(env) {
  const response = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: env.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: env.email, password: env.password }),
  });
  const session = await response.json();
  if (!session.access_token) throw new Error(`demo sign-in failed (${response.status}): run test/seed.sh, or set DEMO_EMAIL / DEMO_PASSWORD`);
  return session;
}
