#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 0 ]; then
  echo "usage: npx -y -p node@24 -- apps/api/scripts/restore-drill.sh" >&2
  echo "It takes no arguments. It only works on a throwaway local database, never --remote." >&2
  exit 2
fi
unset CDPATH CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL CLOUDFLARE_ACCOUNT_ID

SECONDS=0
scripts="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$scripts/../../.." && pwd)"
node="$(node -p process.execPath)"
if ! "$node" -e 'process.exit(import.meta.main === undefined ? 1 : 0)' --input-type=module; then
  echo "restore drill: needs node $(cat "$root/.nvmrc"), run it through npx -y -p node@24 --" >&2
  exit 1
fi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/home"
for database in source restored; do
  mkdir "$work/$database"
  cat >"$work/$database/wrangler.json" <<JSON
{
  "name": "restore-drill",
  "compatibility_date": "2026-12-01",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "restore-drill",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "$root/apps/api/migrations"
    }
  ]
}
JSON
done

d1() {
  local database=$1
  shift
  (cd "$work/$database" && env -i PATH="$(dirname "$node"):/usr/bin:/bin" HOME="$work/home" CI=true \
    WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false \
    "$node" "$root/node_modules/wrangler/bin/wrangler.js" d1 "$@" \
    --config wrangler.json --local) >"$work/wrangler.log" 2>&1 ||
    { cat "$work/wrangler.log" >&2; echo "restore drill: wrangler d1 $1 failed" >&2; exit 1; }
}
tables() {
  "$node" --disable-warning=ExperimentalWarning "$scripts/restore-drill.ts" "$1" \
    "$(find "$work/$2/.wrangler/state/v3/d1" -name '*.sqlite' ! -name metadata.sqlite)" "$work/record.json"
}

echo "Build a local database and seed it"
d1 source migrations apply DB
d1 source execute DB --file "$scripts/restore-drill-seed.sql"
tables record source

echo "Export"
d1 source export DB --output "$work/backup.sql"

echo "Damage"
cat >"$work/damage.sql" <<'SQL'
DELETE FROM transactions WHERE id = 'drill-t2';
UPDATE transactions SET amount_cents = amount_cents * 2;
UPDATE account_balances SET balance_cents = balance_cents + 1;
DELETE FROM rules;
SQL
d1 source execute DB --file "$work/damage.sql"
if tables compare source >"$work/damage.log"; then
  echo "restore drill: the comparison missed the damage" >&2
  exit 1
fi
grep '^DIFFERS' "$work/damage.log" | sed 's/^DIFFERS/  caught/'

echo "Restore into a fresh local database"
d1 restored execute DB --file "$work/backup.sql"
tables compare restored

echo "DRILL PASSED in ${SECONDS}s"
