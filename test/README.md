# local dev/test environment

A throwaway local Supabase stack (Docker) + seeded demo data, for exercising
the app locally — including authenticated views — without ever touching
production.

## prerequisites

- Docker, with the daemon actually running (`docker info` should succeed).
  On this machine we hit a real gotcha getting here: the kernel package had
  been updated but the box hadn't rebooted into it yet, so `dockerd` couldn't
  load a netfilter kernel module it needs — fixed by rebooting. If
  `test/setup-local-db.sh` fails with something like `iptables ... missing
  kernel module?` in `journalctl -u docker`, check `uname -r` against
  `pacman -Q linux` (or your distro's equivalent) — a mismatch means reboot.
- Node 18+ (this repo's version is fine).
- No Supabase CLI install needed — scripts run it via `npx`.

## grants match production

The local stack's default privileges grant every new function, table and sequence to `anon`,
`authenticated` and `service_role` as it's created. `schema.sql` states production's grants
explicitly, but only revokes from `PUBLIC`, so loading it on top of those defaults used to leave
`anon` and `authenticated` with access production doesn't give them: a service-role-only RPC, or
`profiles.email`. `test/setup-local-db.sh` now turns those defaults off while the dump loads, and
the dump's last statements set production's defaults again for the migrations after it. Function
and column grants can be tested here (`test/sql/` does).

## quickstart

```bash
bash test/setup-local-db.sh    # boots local Supabase in Docker (idempotent)
cp test/env.local.example .env.local   # points THIS repo's vite app at it
npm run dev -- --port 8081     # a second dev server, so :8080/prod is untouched
bash test/seed.sh              # populates demo users/vaults/papers/citations
```

Then open <http://localhost:8081>, sign in with any seeded user (same password
for all):

| email | username | notes |
|---|---|---|
| alex.chen@refhub.dev | alex_chen | owns the richest vault (citation graph demo) |
| priya.raman@refhub.dev | priya_raman | visualization researcher |
| marcus.webb@refhub.dev | marcus_webb | systems researcher |
| lin.zhou@refhub.dev | lin_zhou | nlp researcher |
| sara.kessler@refhub.dev | sara_kessler | computational biology |
| tom.becker@refhub.dev | tom_becker | causal inference; owns a forked vault |

password for all: `RefhubDemo123!`

## what gets seeded

`test/seed-local-demo.mjs` (via the Supabase admin API + direct table inserts,
service-role, local-only):

- 6 users across 6 research areas
- 11 vaults spanning every `visibility` level (`public`, `protected`,
  `private`), 5 of them public with a `public_slug`
- 42 papers (real bibliographic metadata — titles/authors/years/venues of
  actual well-known papers, no copied abstracts)
- tags (owner-scoped), attached to roughly half the papers per vault
- a 6-edge citation graph in the `transformer architectures` vault (`cites`,
  `extends`, `related` relations) — good for exercising the citation-graph UI
- `vault_stats` (view/download counts) on every public vault
- `vault_favorites` across users
- one `vault_forks` relationship (tom_becker forks priya_raman's public vault)
- one `smart_collections` entry

`test/fix-profiles.mjs` fills in each seeded user's demo-specific `profiles`
fields (`username`, `bio`, `is_setup`) — the `handle_new_user()` trigger
(issue #232, fixed) already creates a bare row per signup, this just
enriches it.

`test/seed-extra.mjs` adds markdown notes (rendered via the paper dialog's
notes tab) to two papers, flags three as `important`, wires up `alex_chen`'s
"high priority reads" smart collection with a real filter so it actually
matches something, and seeds 4 pending `inbox_items`.

Run all three (or just `test/seed.sh`, which runs them in order) after a
fresh `test/setup-local-db.sh`.

## scale data and performance budgets

`test/seed-scale.sh` (`npm run seed:scale`) loads a large dataset on top of
`test/seed.sh`'s, for issue #275. The SQL is in `test/scale/`:

- about 10,000 public papers, in one 2,500-paper public vault each for
  priya_raman, marcus_webb, lin_zhou and sara_kessler, with keywords, vault
  tags, tag links and relations;
- 2,000 papers of alex_chen's own, in 8 private vaults of 250;
- 100 small public vaults, so the Codex grid has several pages;
- 1,500 researchers, past PostgREST's 1,000-row cap.

`npm run perf:check` then loads each main page cold in headless Chromium,
signed in as the demo user (the public vault page signed out), and compares it
with `test/perf/budgets.json`:

- **requests:** Supabase requests, without CORS preflights;
- **over the wire:** each response gzipped, since the local API doesn't
  compress and production does;
- **first content:** the time until the page shows its first rows;
- **failed requests:** any one fails the check.

It exits non-zero when a page goes over budget, so run it before a release.

```bash
bash test/setup-local-db.sh && bash test/seed.sh
bash test/seed-scale.sh                  # about 10 s
npm run dev -- --port 8081               # in another terminal
npm run perf:check                       # 3 cold loads per page; --runs, --page, --base, --json
```

It reads the Supabase URL and key from `.env.local`, and needs Chromium: set
`CHROME_PATH` if `chromium` isn't on the PATH. The budgets are measurements
with some headroom. A page that needs more should say why in its PR.

## SQL tests

`npm run test:sql` (`test/sql/run.sh`) runs the tests in `test/sql/` against the local stack,
after `test/setup-local-db.sh` and `test/seed.sh`. They check database rules that the vitest suite
can't reach, as the seeded users and under row-level security:

- `api-keys.sql`: every API key includes `vaults:read`, and it can't be taken off;
- `inbox-accept.sql`: accepting an inbox item in the web app: who may file it into which vault,
  with which tags, and that an item is filed once (#225);
- `paper-writes.sql`: who may create and edit papers, in the app and through the API, what an edit
  syncs to (shared papers sync, forks are detached), and that a failure halfway leaves nothing
  behind (#260);
- `tag-writes.sql`: who may create, edit and link tags: a vault's owner and editors, while public
  visibility only grants reading (#242); and which tags a link may use;
- `vault-access.sql`: what `user_can_access_vault()` grants each kind of user, who may record a
  fork, and that a vault can be deleted after it's been forked (#303);
- `user-provider-keys.sql`: users' own Semantic Scholar / OpenAlex keys are the API's alone: no user can read or write a row, not even their own (.netlify#31);
- `vault-publications-authors.sql`: a vault copy's authors default to an empty list, and the backfill keeps `updated_by`;
- `vault-realtime.sql`: which vault topics a tag link or relation change is sent to, and who may
  receive each one (#259).

Each file rolls back everything it does, prints `ok - ...` per check, and stops at the first failure.

CI runs the same three steps (`.github/workflows/sql-tests.yml`) on pull requests and pushes to
`main` that touch `supabase/`, `test/` or the workflow itself. It isn't a required check yet.

## end-to-end suite

`npm run test:e2e` runs the whole app in headless Chromium against the local stack, organised
**view → feature → test**: one folder per view in `test/e2e/views/` (`vault/`, `bibbi/`,
`public/` …), one file per feature (`vault/tools.mjs`: export, tags, analytics), and the tests in
it. It prints that tree with a tick, cross or skip per test, saves a screenshot of each failure
to `node_modules/.cache/refhub-e2e-shots/`, and fails a test on any console error.

```sh
npm run dev                               # the app at http://localhost:8080 (or set E2E_APP_URL)
npm run test:e2e                          # everything
npm run test:e2e -- --view vault          # one view
npm run test:e2e -- --view vault --feature tools
npm run test:all                          # typecheck, lint, vitest, SQL tests, then this suite
```

It signs in as test/seed.sh's demo user (or DEMO_EMAIL / DEMO_PASSWORD) and needs Chromium
(CHROME_PATH, or chromium on the PATH). A test that needs data the seed doesn't have skips with
the reason. To add one, put a `{ name, run }` in the feature's file, or a new file
`views/<view>/<feature>.mjs` exporting `{ auth: 'signed-in' | 'signed-out', tests: [...] }`;
`run(t)` gets `t.b` (the browser: `goto`, `waitFor`, `click`, `type`, `key`), `t.go(path)`,
`t.see(text)`, `t.expect(condition, label)` and `t.skip(reason)`.

## stopping / cleaning up

```bash
bash test/teardown.sh          # stops the Docker containers, drops the data
```

This removes `supabase/config.jsonc` (the scaffolding `supabase init` added)
but never touches `supabase/migrations/`, `supabase/schema.sql`, or anything
under `test/`. It leaves `.env.local` in place — delete that yourself
(`rm .env.local`) if you want your normal `npm run dev` (port 8080) to go back
to pointing at production; the two dev-server instances don't conflict since
they're on different ports either way.

## why `setup-local-db.sh` is not just `supabase start`

`supabase/schema.sql` is a `supabase db dump` snapshot of the
already-migrated public/graphql_public schema. Running `supabase start`
straight against this repo applies `supabase/migrations/*.sql` on a fresh
DB, not `schema.sql` — and the earliest migrations assume objects that were
created directly in the live project (not via a migration file) long before
this repo's migration history starts, so a from-scratch `migrations/`-only
run fails immediately (e.g. `relation "public.publication_relations" does
not exist`). `setup-local-db.sh` works around this by staging `schema.sql`
as a single synthetic earliest migration and temporarily moving the
migrations it already contains aside for the duration of the bootstrap, then
restoring `supabase/migrations/` exactly — so your real migration history is
never modified or committed to. Which migrations it contains comes from
`schema.sql`'s first line, `-- refhub: production schema through migration
<version>`: every later migration applies on top automatically, so a new
migration needs no list entry. (The exception is a migration that creates
something outside the public schema, like a trigger on `auth.users`: a dump
never holds it, so it goes in `NON_PUBLIC_MIGRATIONS` in the script.) The script
then records the local database's migration history as the repo's (every
migration file applied, no synthetic entry), so a new migration can be applied
to an existing local database with `npx supabase migration up`, without
bootstrapping again. See the comment at the top of that script for the full
breakdown.

### refreshing `schema.sql`

```bash
bash test/dump-schema.sh   # production's schema, read-only; asks for the database password
```

It runs `supabase db dump --remote` and writes the first line naming
production's latest applied migration. It refuses to write if production has a
migration the repo doesn't, or if one was applied while it ran. Re-dump once the
latest migrations are in production, then rebuild locally (`setup-local-db.sh`,
`seed.sh`, `npm run test:sql`) to check the new dump.

### regenerating the database types

```bash
npm run types:gen   # src/integrations/supabase/types.ts, from the local database
```

Run it after a migration (applied with `npx supabase migration up`) and commit
the result with the migration. The SQL tests workflow regenerates the types from
its own fresh database and fails if the committed file differs (whitespace
aside), so a schema change can't land without them.
This environment is also what surfaced issues #231, #232,
#233 and #242, all fixed (see `CHANGELOG.md`).
