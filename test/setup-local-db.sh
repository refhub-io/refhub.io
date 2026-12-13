#!/usr/bin/env bash
# Boots a local Supabase stack (Docker) from this repo's schema.sql + real
# migrations, so you get a throwaway Postgres/Auth/Storage/Realtime instance
# that never touches production. Safe to re-run.
#
# Why this script exists instead of a plain `supabase start`: supabase/schema.sql
# is a `supabase db dump` snapshot of the public/graphql_public schemas (plus
# extensions and the supabase_realtime publication wiring) taken at some point
# in the past. Every migration up to that point is already baked into it
# (reapplying them fails with "already exists"), so bootstrapping has to stage
# schema.sql as a single synthetic earliest migration and move the
# already-baked-in migration files out of the way for the duration.
#
# schema.sql was stale for a while -- as of 2026-11-25 it was missing 4 real,
# already-shipped migrations (paper inbox, vault archiving, curated vault
# sections -- see supabase/migrations/20261125000000_wire_handle_new_user_trigger.sql's
# own comment and the PR that fixed issue #231 for the full story), which is
# what POST_DUMP_MIGRATIONS below used to work around. schema.sql has since
# been re-dumped to include them, so POST_DUMP_MIGRATIONS is down to one
# permanent entry rather than four stale ones -- see the comment next to it.
#
#   1. temporarily stages schema.sql as the single earliest migration
#   2. temporarily moves every ALREADY-BAKED-IN migration file out of the way,
#      but leaves the POST_DUMP_MIGRATIONS below in place so they apply on top,
#      in order, right after schema.sql
#   3. runs `supabase start` (or `db reset` if already running) against just that
#   4. records the local database's migration history as the repo's: every
#      migration file applied (the baked-in ones are, through the dump) and no
#      synthetic base entry, so `supabase migration up` applies new migrations
#      to this database later without another bootstrap
#   5. restores supabase/migrations to exactly what it was before, always,
#      even on failure (trap on EXIT) - your real migration history is never
#      touched or committed to.
#
# Prerequisites: Docker daemon running, Node 18+.
set -euo pipefail
cd "$(dirname "$0")/.."       # repo root

HOLD_DIR="test/.migrations-holding"
BASE_MIGRATION="supabase/migrations/00000000000000_base_schema.sql"
POST_DUMP_MIGRATIONS=(
  # Wires handle_new_user() to a trigger on auth.users (issue #232). This is
  # a PERMANENT entry, not drift to clean up later: `supabase db dump` only
  # covers the public/graphql_public schemas, so a trigger on auth.users can
  # never be baked into schema.sql no matter how current the dump is -- this
  # migration file is the only place it's version-controlled. Any *future*
  # migration that touches a non-public/graphql_public schema belongs here
  # too; anything else should go back to zero entries once schema.sql is
  # re-dumped to include it.
  "20261125000000_wire_handle_new_user_trigger.sql"
  # PERMANENT, like the handle_new_user entry above: links vault shares made
  # to an email address to the account behind it, with triggers on auth.users
  # that a re-dumped schema.sql will never include.
  "20261128160000_link_email_shares.sql"
  # PERMANENT for its policy on realtime.messages (#259), which the dump
  # leaves out. Its public-schema parts are in schema.sql already; the file
  # re-creates them harmlessly (CREATE OR REPLACE, DROP ... IF EXISTS).
  "20261129010000_vault_realtime_broadcast.sql"
  # Migrations applied to production after the 2026-12-01 dump go here, until
  # the next re-dump (#302).
  # Every API key includes vaults:read: existing keys get it, and a constraint requires it.
  "20261203000000_api_keys_require_read.sql"
  # vault_publications.authors defaults to an empty list; NULL authors become one.
  "20261204000000_vault_publications_authors_default.sql"
  # Users' own Semantic Scholar / OpenAlex keys, readable only by the API (.netlify#31).
  "20261206000000_user_provider_keys.sql"
  # Vault editors can change and delete a vault's relations (.netlify#49).
  "20261207000000_relations_editor_writes.sql"
  # publication_tags' policies check through SECURITY DEFINER helpers: same rules, far cheaper.
  "20261208000000_publication_tags_rls_helpers.sql"
  # Paging a vault's papers on the server: list_vault_papers() and friends (#295).
  "20261210000000_vault_paging.sql"
  # get_vault_meta() also returns the paper count and latest update (#295, step 3).
  "20261211000000_vault_meta_counts.sql"
  # Paging "all papers" on the server: list_library_papers() and friends (#295, step 2b).
  "20261212000000_library_paging.sql"
  # library_filter_counts(): smart collection counts on the server (#295, step 5).
  "20261213000000_library_filter_counts.sql"
  # library_match_candidates(): the inbox's duplicate and suggestion candidates on the server (#295, step 5).
  "20261214000000_library_match_candidates.sql"
  # library_match_candidates() ranks ties on an identical title, then every shared word (#295).
  "20261215000000_library_match_ranking.sql"
  # A Codex topic's papers a page at a time: list_codex_topic_papers() and friends (#295, step 6).
  "20261216000000_codex_topic_paging.sql"
  # Detach a synced paper into a copy of your own (#298).
  "20261217000000_detach_vault_publication.sql"
  # Drops get_library(), get_vault_content() and get_codex_topic(): every list pages (#295, step 6).
  "20261218000000_drop_full_load_functions.sql"
  # Faster library paging; list_library_papers() returns the page's stored PDFs (#295 follow-up).
  "20261219000000_faster_library_paging.sql"
  # vaults' and vault_publications' row-level security through helpers: same rules, far cheaper.
  "20261220000000_cheaper_vault_policies.sql"
  # fill_display_fields() in PL/pgSQL: same results, cheaper per call.
  "20261220010000_fill_display_fields_plpgsql.sql"
  # Removing a share clears that person's approved access request, so they can ask again.
  "20261221000000_revoked_share_clears_request.sql"
)

cleanup() {
  # restore supabase/migrations to its real, untouched state no matter what.
  rm -f "$BASE_MIGRATION"
  if [[ -d "$HOLD_DIR" ]]; then
    mv "$HOLD_DIR"/*.sql supabase/migrations/ 2>/dev/null || true
    rmdir "$HOLD_DIR" 2>/dev/null || true
  fi
}
trap cleanup EXIT

if ! docker info >/dev/null 2>&1; then
  echo "error: Docker daemon is not reachable. Start Docker first (sudo systemctl start docker), then re-run this script." >&2
  exit 1
fi

if [[ ! -f supabase/config.jsonc && ! -f supabase/config.toml ]]; then
  echo "==> no supabase/config.jsonc found, running 'supabase init'"
  npx --yes supabase init --with-vscode-settings=false
fi

echo "==> staging schema.sql + the post-dump migrations for this bootstrap"
mkdir -p "$HOLD_DIR"
keep_pattern='! -name 00000000000000_base_schema.sql'
for f in "${POST_DUMP_MIGRATIONS[@]}"; do keep_pattern+=" ! -name $f"; done
# shellcheck disable=SC2086
find supabase/migrations -maxdepth 1 -name '*.sql' $keep_pattern -exec mv {} "$HOLD_DIR/" \;
# The local stack's default privileges grant every new function, table and sequence to anon,
# authenticated and service_role as it's created. schema.sql states production's grants
# explicitly but only revokes from PUBLIC, so loaded on top of those defaults it would leave
# anon and authenticated with access production doesn't give them (a service-role-only function,
# profiles.email). Turn the defaults off while it loads. The dump ends by setting production's
# defaults again, so migrations applied after it get the same automatic grants as in production.
DEFAULT_ROLES="anon, authenticated, service_role"
{
  echo "-- Added by test/setup-local-db.sh: load the dump with production's grants only."
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM $DEFAULT_ROLES;"
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM $DEFAULT_ROLES;"
  echo "ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM $DEFAULT_ROLES;"
  cat supabase/schema.sql
} > "$BASE_MIGRATION"

echo "==> starting local Supabase stack"
if npx --yes supabase status >/dev/null 2>&1; then
  npx --yes supabase db reset
else
  npx --yes supabase start
fi

# The history now lists the synthetic base migration, whose file goes away on exit, and not the
# baked-in migrations moved aside. `supabase migration up` then refused to run ("Remote migration
# versions not found in local migrations directory"), and without the base entry it would replay
# the baked-in migrations. Record it as the repo's instead, once the files are back (repair reads
# them). Local only: repair targets the linked project only with --remote.
echo "==> recording the migration history as the repo's"
mapfile -t baked_in < <(find "$HOLD_DIR" -maxdepth 1 -name '*.sql' -printf '%f\n' | sed -E 's/_.*//' | sort)
cleanup
npx --yes supabase migration repair --status reverted 00000000000000 >/dev/null
if (( ${#baked_in[@]} )); then
  npx --yes supabase migration repair --status applied "${baked_in[@]}" >/dev/null
fi

echo ""
echo "==> local stack is up:"
echo "    API:     http://127.0.0.1:54321"
echo "    DB:      postgresql://postgres:postgres@127.0.0.1:54322/postgres"
echo "    Studio:  http://127.0.0.1:54323"
echo "    Mailpit: http://127.0.0.1:54324"
echo ""
echo "next steps:"
echo "  1. cp test/env.local.example .env.local     (if you don't already have one)"
echo "  2. npm run dev -- --port 8081               (a second dev server so prod stays untouched on 8080)"
echo "  3. bash test/seed.sh                         (populate demo users/vaults/papers)"
