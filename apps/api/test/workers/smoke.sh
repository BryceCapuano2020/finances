#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export WRANGLER_HIDE_BANNER=true
mkdir -p ../web/dist
state="$(mktemp -d)"
port=$((20000 + RANDOM % 20000))
log="$state/dev.log"
cleanup() {
  [ -z "${pid:-}" ] || kill "$pid" 2>/dev/null || true
  rm -rf "$state"
}
trap cleanup EXIT

npx wrangler d1 migrations apply DB --local --persist-to "$state" >/dev/null
npx wrangler dev --local --persist-to "$state" --port "$port" --ip 127.0.0.1 >"$log" 2>&1 &
pid=$!

status() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$1" || true; }
for _ in $(seq 1 120); do
  [ "$(status /health)" = 200 ] && break
  kill -0 "$pid" 2>/dev/null || { cat "$log"; exit 1; }
  sleep 0.5
done

expect() {
  local got
  got="$(status "$1")"
  [ "$got" = "$2" ] || { echo "smoke: $1 returned $got, expected $2" >&2; cat "$log" >&2; exit 1; }
}
expect /health 200
expect /api/snapshot 401
echo "smoke: worker boots on workerd with every migration applied to local D1"
