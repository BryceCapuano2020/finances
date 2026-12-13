#!/usr/bin/env bash
set -euo pipefail

assume_yes=0
dry_run=0
for arg in "$@"; do
  case "$arg" in
    --yes) assume_yes=1 ;;
    --dry-run) dry_run=1 ;;
    *) echo "usage: scripts/deploy.sh [--yes] [--dry-run]" >&2; exit 2 ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"
root=$PWD
node_run=(npx -y -p "node@$(cat .nvmrc)" --)
wrangler=("${node_run[@]}" npx wrangler)

fail() { echo "deploy: $*" >&2; exit 1; }

remote() {
  if [ "$dry_run" = 1 ]; then
    echo "[dry-run] would run in apps/api: $*"
  else
    (cd "$root/apps/api" && "$@")
  fi
}

[ -z "$(git status --porcelain)" ] || fail "working tree is not clean"
git fetch -q origin main
sha=$(git rev-parse HEAD)
[ "$sha" = "$(git rev-parse origin/main)" ] || fail "HEAD is not origin/main"
short=$(git rev-parse --short HEAD)

"${node_run[@]}" npm ci
"${node_run[@]}" npm run check

app_origin=$(grep -m1 '"APP_ORIGIN"' apps/api/wrangler.jsonc | sed -E 's/.*"APP_ORIGIN" *: *"([^"]+)".*/\1/')
[ -n "$app_origin" ] || fail "APP_ORIGIN not found in wrangler.jsonc"

echo "Migrations not yet applied:"
remote "${wrangler[@]}" d1 migrations list DB --remote

if [ "$dry_run" = 0 ] && [ "$assume_yes" = 0 ]; then
  printf 'Deploy %s to %s? Type yes: ' "$short" "$app_origin" >/dev/tty
  read -r answer </dev/tty
  [ "$answer" = "yes" ] || fail "cancelled"
fi

log="$(git rev-parse --path-format=absolute --git-common-dir)/deploy-log.txt"
if [ "$dry_run" = 1 ]; then
  echo "[dry-run] would run in apps/api: ${wrangler[*]} d1 time-travel info finances"
  echo "[dry-run] would append the bookmark, $sha and the UTC time to $log"
  bookmark="<bookmark>"
else
  info=$(cd apps/api && "${wrangler[@]}" d1 time-travel info finances)
  bookmark=$(grep -oE '[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]+' <<<"$info" | head -n1 || true)
  [ -n "$bookmark" ] || fail "no bookmark in time-travel output: $info"
  echo "Restore point: $bookmark"
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $sha $bookmark" >>"$log"
fi

remote "${wrangler[@]}" d1 migrations apply DB --remote
if [ "$dry_run" = 1 ]; then
  echo "[dry-run] would run: npm run build -w @finances/web"
  echo "[dry-run] would run in apps/api: ${wrangler[*]} deploy"
  echo "[dry-run] would check $app_origin/health and tag deploy-<utc>-$short"
  exit 0
fi

"${node_run[@]}" npm run build -w @finances/web

deploy_out=$(cd apps/api && "${wrangler[@]}" deploy 2>&1 | tee /dev/stderr)
version=$(grep -oE 'Current Version ID: *[0-9a-f-]+' <<<"$deploy_out" | awk '{print $NF}' || true)
echo "Version: ${version:-unknown}"

healthy=0
for _ in 1 2 3 4 5; do
  if curl -fsS "$app_origin/health" >/dev/null; then healthy=1; break; fi
  sleep 3
done
if [ "$healthy" = 0 ]; then
  echo "Health check failed. Roll back with:" >&2
  echo "  (cd apps/api && npx wrangler rollback)" >&2
  echo "  (cd apps/api && npx wrangler d1 time-travel restore finances --bookmark=$bookmark)" >&2
  exit 1
fi

tag="deploy-$(date -u +%Y%m%d-%H%M)-$short"
git tag -a "$tag" -m "Deploy $short${version:+ version $version}"
git push origin "refs/tags/$tag"
echo "Deployed $short. Tag $tag."
