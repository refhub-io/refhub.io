#!/usr/bin/env bash
# Boots a local Supabase stack (Docker) from this repo's schema.sql + real
# migrations, so you get a throwaway Postgres/Auth/Storage/Realtime instance
# that never touches production. Safe to re-run.
#
# Why this script exists instead of a plain `supabase start`: supabase/schema.sql
# is a `supabase db dump` of production's public/graphql_public schemas (plus
# extensions and the supabase_realtime publication wiring), taken with
# test/dump-schema.sh. Every migration up to that dump is already baked into it
# (reapplying them fails with "already exists"), and the earliest migrations
# assume objects that never had a migration, so bootstrapping has to stage
# schema.sql as a single synthetic earliest migration and move the
# already-baked-in migration files out of the way for the duration.
#
# Which migrations are baked in comes from schema.sql's first line, which
# test/dump-schema.sh writes: "-- refhub: production schema through migration
# <version>". Every migration up to that version is moved aside; every later
# one applies on top, in order. Nothing to list by hand when adding a migration.
#
#   1. temporarily stages schema.sql as the single earliest migration
#   2. temporarily moves the migration files up to the dump's version out of
#      the way, except NON_PUBLIC_MIGRATIONS below, so those and every later
#      migration apply on top, in order, right after schema.sql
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
# Migrations a dump can never contain, however recent: `supabase db dump` only covers the
# public/graphql_public schemas, so what they create in other schemas exists only in these files.
# They always apply on top of the dump. A new migration belongs here only if it creates something
# outside those schemas (a trigger on auth.users, a policy on realtime.messages or storage.objects);
# its public-schema parts must be safe to re-run (CREATE OR REPLACE, DROP ... IF EXISTS).
NON_PUBLIC_MIGRATIONS=(
  # Wires handle_new_user() to a trigger on auth.users (#232).
  "20261125000000_wire_handle_new_user_trigger.sql"
  # Links vault shares made to an email address to the account behind it: triggers on auth.users.
  "20261128160000_link_email_shares.sql"
  # The vault topic's policy on realtime.messages (#259).
  "20261129010000_vault_realtime_broadcast.sql"
)

# The last migration the dump contains, from the line test/dump-schema.sh puts first.
DUMP_VERSION=$(head -n 1 supabase/schema.sql | sed -nE 's/^-- refhub: production schema through migration ([0-9]+)$/\1/p')
if [[ -z "$DUMP_VERSION" ]]; then
  echo "error: supabase/schema.sql doesn't start with '-- refhub: production schema through migration <version>'." >&2
  echo "       Re-dump it with test/dump-schema.sh, or add the line naming the last migration it contains." >&2
  exit 1
fi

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

echo "==> staging schema.sql + the migrations newer than it for this bootstrap"
mkdir -p "$HOLD_DIR"
# Versions compare as strings: the oldest files are 001..013, then 14-digit timestamps.
for f in supabase/migrations/*.sql; do
  name=$(basename "$f")
  version=${name%%_*}
  [[ "$f" == "$BASE_MIGRATION" ]] && continue
  [[ "$version" > "$DUMP_VERSION" ]] && continue
  [[ " ${NON_PUBLIC_MIGRATIONS[*]} " == *" $name "* ]] && continue
  mv "$f" "$HOLD_DIR/"
done
echo "    schema.sql has every migration through $DUMP_VERSION; these apply on top:"
find supabase/migrations -maxdepth 1 -name '*.sql' ! -name "$(basename "$BASE_MIGRATION")" -printf '      %f\n' | sort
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
