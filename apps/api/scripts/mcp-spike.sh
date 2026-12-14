#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export WRANGLER_HIDE_BANNER=true
mkdir -p ../web/dist
state="$(mktemp -d)"
port="${PORT:-$((20000 + RANDOM % 20000))}"
origin="http://localhost:$port"
redirect="http://localhost:6274/callback"
cleanup() {
  [ -z "${pid:-}" ] || kill "$pid" 2>/dev/null || true
  rm -rf "$state"
}
trap cleanup EXIT

npx wrangler d1 migrations apply DB --local --persist-to "$state" >/dev/null
npx wrangler d1 execute DB --local --persist-to "$state" --command \
  "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('a1','manual','e1','Sample Checking','Sample Bank','cash','checking',100000,'2026-01-01T00:00:00Z')" >/dev/null
npx wrangler dev --local --persist-to "$state" --port "$port" --ip localhost \
  --var "APP_ORIGIN:$origin" --var MCP_SPIKE_AUTO_APPROVE:true >"$state/dev.log" 2>&1 &
pid=$!
for _ in $(seq 1 120); do
  curl -sf "$origin/health" >/dev/null && break
  kill -0 "$pid" 2>/dev/null || { cat "$state/dev.log"; exit 1; }
  sleep 0.5
done

step() { printf '\n== %s\n' "$1"; }

step "unauthenticated /mcp"
curl -s -o /dev/null -D - -X POST "$origin/mcp" | grep -iE "^HTTP|^www-authenticate"

step "protected resource metadata"
curl -s "$origin/.well-known/oauth-protected-resource/mcp"; echo
step "authorization server metadata"
curl -s "$origin/.well-known/oauth-authorization-server"; echo

register() {
  curl -s -X POST "$origin/oauth/register" -H 'content-type: application/json' \
    -d "{\"client_name\":\"Spike\",\"redirect_uris\":[\"$redirect\"],\"token_endpoint_auth_method\":\"none\"}" |
    node -e 'process.stdin.on("data",d=>process.stdout.write(JSON.parse(d).client_id))'
}

token_for() {
  local client_id verifier challenge code
  client_id="$(register)"
  echo "registered client $client_id" >&2
  verifier="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64url"))')"
  challenge="$(node -e 'process.stdout.write(require("crypto").createHash("sha256").update(process.argv[1]).digest("base64url"))' "$verifier")"
  code="$(curl -s -o /dev/null -w '%{redirect_url}' -G "$origin/oauth/authorize" \
    --data-urlencode response_type=code --data-urlencode "client_id=$client_id" \
    --data-urlencode "redirect_uri=$redirect" --data-urlencode "scope=$1" \
    --data-urlencode state=s1 --data-urlencode "code_challenge=$challenge" \
    --data-urlencode code_challenge_method=S256 --data-urlencode "resource=$origin/mcp" |
    node -e 'process.stdin.on("data",d=>process.stdout.write(new URL(d).searchParams.get("code")))')"
  curl -s -X POST "$origin/oauth/token" --data-urlencode grant_type=authorization_code \
    --data-urlencode "code=$code" --data-urlencode "redirect_uri=$redirect" \
    --data-urlencode "client_id=$client_id" --data-urlencode "code_verifier=$verifier" \
    --data-urlencode "resource=$origin/mcp" |
    node -e 'process.stdin.on("data",d=>process.stdout.write(JSON.parse(d).access_token))'
}

step "dynamic client registration and token exchange"
read_token="$(token_for ledger:read)"
write_token="$(token_for "ledger:read ledger:write")"

rpc() {
  curl -s -D - -X POST "$origin/mcp" -H "authorization: Bearer $1" \
    -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$2\",\"params\":$3}" | grep -viE "^(date|content-length|connection|access-control|vary)"
  echo
}

step "read token: tools/list"
rpc "$read_token" tools/list '{}'
step "read token: ping"
rpc "$read_token" tools/call '{"name":"ping","arguments":{}}'
step "read token: spike_write"
rpc "$read_token" tools/call '{"name":"spike_write","arguments":{"note":"x"}}'
step "write token: spike_write"
rpc "$write_token" tools/call '{"name":"spike_write","arguments":{"note":"x"}}'

if [ "${INSPECTOR:-}" = 1 ]; then
  step "MCP Inspector CLI: tools/list"
  npx -y --package=@modelcontextprotocol/inspector@2.19.0 -- mcp-inspector --cli "$origin/mcp" --transport http \
    --header "Authorization: Bearer $read_token" --method tools/list
  step "MCP Inspector CLI: ping"
  npx -y --package=@modelcontextprotocol/inspector@2.19.0 -- mcp-inspector --cli "$origin/mcp" --transport http \
    --header "Authorization: Bearer $read_token" --method tools/call --tool-name ping
fi

step "worker log errors"
grep -iE "error|exception" "$state/dev.log" || echo none
