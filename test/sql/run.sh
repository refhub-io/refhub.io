#!/usr/bin/env bash
# Runs the SQL tests in test/sql/ against the local stack (test/setup-local-db.sh, then
# test/seed.sh). Each file rolls back everything it does, prints "ok - ..." per check, and stops
# at the first one that fails.
set -euo pipefail
cd "$(dirname "$0")/../.."     # repo root

DB_CONTAINER="$(docker ps --filter "publish=54322" --format '{{.Names}}' | head -1)"
if [[ -z "$DB_CONTAINER" ]]; then
  echo "error: no local Supabase database on port 54322. Run test/setup-local-db.sh and test/seed.sh first." >&2
  exit 1
fi

status=0
for file in test/sql/*.sql; do
  echo "==> $file"
  if ! docker exec -i "$DB_CONTAINER" psql -U postgres -X -q -v ON_ERROR_STOP=1 < "$file" 2>&1 \
       | sed -n -e 's/^NOTICE:  //p' -e '/ERROR/p'; then
    status=1
  fi
done
exit "$status"
