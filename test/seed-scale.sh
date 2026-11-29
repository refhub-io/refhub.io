#!/usr/bin/env bash
# Loads the scale dataset (issue #275) on top of test/seed.sh's demo data: about 10,000 public
# papers in four public vaults, 2,000 papers of the demo user's own, 100 small public vaults and
# 1,500 researchers. test/perf/check.mjs measures the pages against test/perf/budgets.json on it.
# Local-only. Run test/setup-local-db.sh and test/seed.sh first; to start over, run both again.
set -euo pipefail
cd "$(dirname "$0")/.."       # repo root

DB_CONTAINER="$(docker ps --filter "publish=54322" --format '{{.Names}}' | head -1)"
if [[ -z "$DB_CONTAINER" ]]; then
  echo "error: no local Supabase database on port 54322. Run test/setup-local-db.sh and test/seed.sh first." >&2
  exit 1
fi
query() { docker exec "$DB_CONTAINER" psql -U postgres -X -tAc "$1"; }
if [[ "$(query "select count(*) from public.profiles where username = 'alex_chen'")" != "1" ]]; then
  echo "error: the demo data isn't loaded. Run test/seed.sh first." >&2
  exit 1
fi
if [[ "$(query "select count(*) from public.vaults where public_slug = 'corpus-priya-raman'")" != "0" ]]; then
  echo "error: the scale data is already loaded. For a fresh copy, run test/setup-local-db.sh and test/seed.sh again." >&2
  exit 1
fi

for part in corpus codex-vaults researchers; do
  echo "==> test/scale/$part.sql"
  docker exec -i "$DB_CONTAINER" psql -U postgres -X -q -v ON_ERROR_STOP=1 < "test/scale/$part.sql"
done
echo ""
echo "scale data loaded. Measure it with: npm run perf:check"
