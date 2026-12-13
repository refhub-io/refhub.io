#!/usr/bin/env bash
# Re-dumps production's schema into supabase/schema.sql, the base test/setup-local-db.sh builds
# the local database from. Reads production; changes nothing there.
#
# The first line it writes names the last migration production had applied when the dump was
# taken: "-- refhub: production schema through migration <version>". test/setup-local-db.sh
# treats every migration up to that version as part of the dump and applies every later one on
# top, so nothing has to be listed by hand.
#
# Needs the project linked (`supabase link`) and its database password: the CLI asks for it, or
# reads SUPABASE_DB_PASSWORD. Run it from a clean checkout of main once the latest migrations are
# applied in production, then run test/setup-local-db.sh, test/seed.sh and `npm run test:sql`.
set -euo pipefail
cd "$(dirname "$0")/.."       # repo root

# Production's applied migrations, newest last, one version per line.
remote_versions() {
  npx --yes supabase migration list --remote --output-format json 2>/dev/null | node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      const j = JSON.parse(s.slice(s.indexOf("{")));
      const versions = j.migrations.map((m) => m.remote).filter(Boolean).sort();
      if (!versions.length) { console.error("no migrations listed for production"); process.exit(1); }
      process.stdout.write(versions.join("\n") + "\n");
    });'
}

before=$(remote_versions)
latest=$(tail -n 1 <<<"$before")

# Production must not have migrations the repo lacks: the local database couldn't reproduce them.
missing=$(comm -23 <(sort <<<"$before") <(find supabase/migrations -maxdepth 1 -name '*.sql' -printf '%f\n' | sed -E 's/_.*//' | sort))
if [[ -n "$missing" ]]; then
  echo "error: production has migrations that aren't in supabase/migrations:" >&2
  echo "$missing" >&2
  exit 1
fi

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
echo "==> dumping production's schema (through migration $latest)"
npx --yes supabase db dump --remote -f "$tmp"

# A migration applied while the dump ran would leave the first line wrong.
if [[ "$(remote_versions)" != "$before" ]]; then
  echo "error: production's migrations changed during the dump; run it again." >&2
  exit 1
fi

{
  echo "-- refhub: production schema through migration $latest"
  cat "$tmp"
} > supabase/schema.sql
echo "==> supabase/schema.sql updated. Next: bash test/setup-local-db.sh && bash test/seed.sh && npm run test:sql"
