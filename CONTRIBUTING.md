# Contributing to refhub.io

This is the process guide for product, code, and documentation changes in `refhub.io`. `AGENTS.md` gives coding agents the local repo rules; `.github/refhub-identity.md` is the visual and product identity source of truth.

## Brand, style, and identity

Before UI, copy, visual, or interaction changes, read `.github/refhub-identity.md`. Preserve the dark-first, keyboard-first product identity, Plus Jakarta Sans / JetBrains Mono roles, lowercase copy, `//` comment headings, and snake_case in monospace contexts.

Core rules:

- Prefer concise, practical wording over marketing copy.
- Preserve lowercase, `//` comment-style headings, snake_case labels, and monospace conventions where the repo surface already uses them.
- Keep examples concrete and operational: vaults, papers, tags, relations, PDFs, exports, agents, and API keys.
- Do not introduce a one-off visual, copy, naming, or interaction style for a single feature.

## Existing conventions

Before UI, copy, visual, or interaction changes, read `.github/refhub-identity.md`.

Follow the existing refhub style:

- dark-first, keyboard-first UI;
- Plus Jakarta Sans and JetBrains Mono roles;
- lowercase copy, `//` comment-style headings, and snake_case in monospace contexts;
- existing shadcn/ui, Tailwind, React Query, and keyboard-context patterns.

Do not invent a new visual language for one feature.

## Engineering rules

These come from the 2026-11 code audit (findings FE-, BE-, CLI-, C-; milestone v2.5, tracked in #270). Every finding was a copy that drifted, a write that could half-apply, a read that stopped at 1,000 rows, or an error that looked like data. New code follows these rules; a PR that can't should say why.

1. **One source of truth.** A rule, list, mapping or pattern lives in one module, and everything else imports it. If a copy has to exist (SQL and TypeScript, web and API, Postgres and the browser), a test pins the copies together: `BIBLIOGRAPHIC_FIELDS` is checked against the migrations, the BibTeX exporters share `bibtex-golden.json` with the API, `md5.ts` is checked against values Postgres computed.
2. **Writes are atomic, and the database checks them.** A change to more than one row or table goes through one database function in one transaction, never a chain of browser writes that can stop half way. A `SECURITY DEFINER` function sets `search_path = ''`, checks the caller itself (`can_edit_vault`, a member check), and re-reads anything it can read rather than trusting values the client sends.
3. **Never stop at 1,000 rows without saying so.** PostgREST answers an unpaged select with its first 1,000 rows and no error. A read that can grow past that pages (`fetchAllRows`, `fetchAllRowsForIds`) or goes through a paged database function; long id lists are sent in chunks.
4. **Errors surface; a failure is never cached as data.** Don't turn an error into an empty result. Ignore one only for a hint (a count, a banner), with a comment saying so.
5. **Types come from the schema.** Domain types derive from the generated `Tables<>` (`src/integrations/supabase/types.ts`, regenerated with `npm run types:gen`). A `jsonb` result or argument of a database function crosses through `fromJson` / `toJson` (`src/lib/json.ts`), never an ad-hoc `as unknown as`, and its shape is pinned by the function's SQL test.
6. **Access is decided in the database.** Row-level security and permission-checking functions decide who reads and writes what; the UI only reflects it. Data for people outside a vault goes through `readable_vault_publications`, which blanks members-only fields. In the API, each route declares whether it runs as the user (`rls: true`) or as the service role, with a reason.
7. **The API owns outside lookups and exports.** DOI resolution, Semantic Scholar, BibTeX export and other third-party calls go through the API (`.netlify`), not the browser.
8. **One way to do each UI thing.** Toasts through `src/lib/toast`, loaders from `components/ui/loading`, shortcuts through `KeyboardContext`, copy per `.github/refhub-identity.md`.
   Pictures through `ProgressiveImage` (the app's own, after `npm run images:build`) or `ProgressiveRemoteImage` (someone else's URL, such as an avatar): they hold their space from the first frame and morph from a blurred placeholder. Nothing on a page moves once it has drawn: see rule 12.
9. **Database functions are measured at scale.** Run them against `npm run seed:scale` data and keep them well inside the 8 s statement timeout for signed-in users. Don't recompute a set per row (an O(n²) loop), and remember that RLS policies run per row.
10. **Every change is tested where it can break.** A test that fails first, then passes: unit tests for logic, `test/sql/` for every migration and permission, a browser check for UI. CI runs typecheck, lint with zero warnings, vitest and the SQL tests.
11. **Contracts across repos are checked.** Anything the web app, the API, the CLI and the skill must agree on (routes, export format, relation types, pinned versions) has a test or a scheduled check that fails when they drift.
12. **A section waits for its data or reserves its final size.** Nothing on a page moves once it has drawn. A section either draws once everything it shows is known (badges, counts, buttons that depend on access or sign-in), or holds the size its final content needs from the first frame: a fixed slot, a min-width or min-height, a placeholder of the same size, or a control that's always there and disabled until it applies. A piece that pops in later must not reflow a wrapping row or push the content down. Until sign-in is known, a page draws no layout that depends on it. The end-to-end `layout` view measures the main pages twice, once with sign-in held back on purpose as for someone returning after an hour, and allows no shift worth seeing (#512).

## Scope and branch discipline

Do the work that was asked for. Keep unrelated refactors, dependency churn, formatting sweeps, and opportunistic cleanup out of focused PRs unless they are required.

## Pull requests

Never commit directly to `main`.

Use a fresh branch from current `origin/main`:

- `fix/...` for bugs.
- `feature/...` for user-facing features.
- `docs/...` for documentation-only changes.
- `chore/...` for maintenance.

Open a PR for every change, including small docs/process changes.

## Verification

Run checks that match the changed surface:

```sh
npx vitest run
npm run typecheck
npx eslint <changed files>
```

Use `npm run typecheck`, as CI does, not a bare `npx tsc --noEmit`: the root `tsconfig.json` only lists project references, so the bare command checks no files and always passes.

For a migration, regenerate the database types too, with the local stack up (`bash test/setup-local-db.sh`, then `npx supabase migration up` for a new one): `npm run types:gen`, and commit `src/integrations/supabase/types.ts` with it. CI's SQL job fails when the committed types don't match the database.

Before a PR, run the whole app's checks with the local stack up and the app running: `npm run test:all` (typecheck, lint, vitest, the SQL tests and the end-to-end suite in `test/e2e/`, see `test/README.md`). Add an end-to-end test for a new view or feature, in `test/e2e/views/<view>/<feature>.mjs`.

For UI changes, also exercise the change in a browser. Verify responsive layout for mobile-sized and desktop-sized viewports when layout is touched.

## Changelog and semver

Keep `CHANGELOG.md` current in the same PR as the shipped change. The file uses Keep a Changelog and Semantic Versioning.

Bump `package.json` for shipped changes and keep `package-lock.json` in sync:

```sh
npm install --package-lock-only
```

- Patch: fixes and small tweaks.
- Minor: new user-facing features; also add a top entry in `src/config/changelog.ts` so signed-in users see the update.
- Major: breaking changes or a genuinely new product chapter; also create a GitHub Release with tag and release notes.

Process-only docs may be handled as docs-only PRs when they do not ship product/runtime behavior.

## Security and credentials

Never commit API keys, bearer tokens, local env files, private user data, or user-specific credentials. Examples must use placeholders only.
