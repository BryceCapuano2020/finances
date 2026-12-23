#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export WRANGLER_HIDE_BANNER=true
state="$(mktemp -d)"
log="$state/dev.log"
cleanup() {
  [ -z "${pid:-}" ] || kill "$pid" 2>/dev/null || true
  rm -rf "$state"
}
trap cleanup EXIT

mkdir -p "$state/site/assets"
echo '<!doctype html><title>app</title>' >"$state/site/index.html"
echo 'export {};' >"$state/site/assets/app-1a2b.js"
cp ../web/public/_headers "$state/site/"
config="$state/wrangler.json"
node -e '
  const [state] = process.argv.slice(1);
  const at = require("node:path").resolve;
  const { $schema, env, ...config } = JSON.parse(require("node:fs").readFileSync("wrangler.jsonc", "utf8"));
  config.main = at(config.main);
  config.assets.directory = at(state, "site");
  config.d1_databases[0].migrations_dir = at(config.d1_databases[0].migrations_dir);
  require("node:fs").writeFileSync(at(state, "wrangler.json"), JSON.stringify(config));
' "$state"

npx wrangler d1 migrations apply DB --config "$config" --local --persist-to "$state" >/dev/null
free_port() { node -e 'const s = require("node:net").createServer().listen(0, "127.0.0.1", () => { console.log(s.address().port); s.close(); })'; }
status() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$1" || true; }
boot() {
  port="$(free_port)"
  npx wrangler dev --config "$config" --local --persist-to "$state" --port "$port" --ip 127.0.0.1 >"$log" 2>&1 &
  pid=$!
  for _ in $(seq 1 120); do
    kill -0 "$pid" 2>/dev/null || return 1
    [ "$(status /health)" = 200 ] && return 0
    sleep 0.5
  done
}
for try in 1 2 3; do
  boot && break
  if [ "$try" = 3 ] || ! grep -q "Address already in use" "$log"; then cat "$log"; exit 1; fi
  echo "smoke: port $port was taken, trying another" >&2
done

fail() { echo "smoke: $1" >&2; cat "$log" >&2; exit 1; }
expect() {
  local got
  got="$(status "$1")"
  [ "$got" = "$2" ] || fail "$1 returned $got, expected $2"
}
expect_served() {
  local got mode
  for mode in cors no-cors navigate; do
    got="$(curl -s -H "Sec-Fetch-Mode: $mode" -o /dev/null -w '%{http_code}|%{content_type}|%header{cache-control}' "http://127.0.0.1:$port$1" || true)"
    [[ "$got" == $2 ]] || fail "$1 as $mode returned $got, expected $2"
  done
}
expect /health 200
expect /api/snapshot 401
expect /api/nothing-here 401
expect_served /assets/app-1a2b.js '200|text/javascript*|public, max-age=31536000, immutable'
for missing in /assets/app-gone.js /assets/app-gone.css /assets/font-gone.woff2 /assets/ /assets/deeper/gone.js //assets/gone.js /%61ssets/gone.js; do
  expect_served "$missing" '404|text/plain*|no-store'
done
for page in / /wealth /connect/abc /oauth-return /api /assets; do
  expect_served "$page" '200|text/html*|*'
done
for spelling in //api/snapshot /api%2Fsnapshot /%61pi/snapshot; do
  got="$(curl -s -o /dev/null -w '%{http_code}|%header{location}' "http://127.0.0.1:$port$spelling?a=1")"
  [ "$got" = "307|/api/snapshot?a=1" ] || fail "$spelling returned $got, expected a redirect to the Worker route"
done
curl -sI "http://127.0.0.1:$port/connect/abc" | grep -qi '^content-security-policy:' || fail "the app page lost its security headers"
echo "smoke: worker boots on workerd with every migration applied to local D1, and missing assets are 404"
