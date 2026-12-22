#!/usr/bin/env bash
set -euo pipefail

assume_yes=0
dry_run=0
for arg in "$@"; do
  case "$arg" in
    --yes) assume_yes=1 ;;
    --dry-run) dry_run=1 ;;
    *) echo "usage: [DEPLOY_SHA=<tested sha on main>] scripts/deploy.sh [--yes] [--dry-run]" >&2; exit 2 ;;
  esac
done

cd "$(git rev-parse --show-toplevel)"
root=$PWD
node_run=(npx -y -p "node@$(cat .nvmrc)" --)
wrangler=("${node_run[@]}" npx wrangler)

fail() { echo "deploy: $*" >&2; exit 1; }
on_main() { git merge-base --is-ancestor "$1" origin/main; }

remote() {
  if [ "$dry_run" = 1 ]; then
    echo "[dry-run] would run in apps/api: $*"
  else
    (cd "$root/apps/api" && "$@")
  fi
}

reader_fix=6b05a35809a8c3bd32aa21c1d6543a0a7403fee3
live_survives_new_rows() {
  local live
  live=$(git for-each-ref --sort=-creatordate --count=1 --format='%(refname)' 'refs/tags/deploy-*')
  [ -n "$live" ] && git merge-base --is-ancestor "$reader_fix" "$live" 2>/dev/null
}

plan_rollback() {
  local listed="$1" names files=() name rows
  names=$(grep -oE '[0-9]{4}_[A-Za-z0-9_-]+\.sql' <<<"$listed" | sort -u || true)
  rows=$(grep -cE '(^|[^0-9])[0-9]{4}_' <<<"$listed" || true)
  if [ "$rows" -ne "$(grep -c . <<<"$names" || true)" ] || { [ "$rows" -eq 0 ] && ! grep -q 'No migrations to apply' <<<"$listed"; }; then
    effect="changes: cannot read the list of migrations"
  else
    for name in $names; do files+=("$root/apps/api/migrations/$name"); done
    effect=$(${node_run[@]+"${node_run[@]}"} node "$root/scripts/migration-effect.ts" ${files[@]+"${files[@]}"}) || effect="changes: the migration check failed"
  fi
  if [[ "$effect" == adds:* ]] && ! live_survives_new_rows; then
    effect="changes: the live version is unknown or cannot read change log rows for new tables"
  fi
  case "$effect" in adds:*) undo="worker only" ;; *) undo="worker and database" ;; esac
  echo "If this deploy fails, roll back: $undo ($effect)"
}

rollback_hint() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $sha failed, roll back: $undo ($effect)" >>"$log"
  echo "Deploy did not finish. Roll back: $undo ($effect)" >&2
  echo "  (cd apps/api && npx wrangler rollback)" >&2
  if [ "$undo" = "worker only" ]; then
    echo "  Leave the database alone. Its restore point is $bookmark." >&2
  else
    echo "  (cd apps/api && npx wrangler d1 time-travel restore finances --bookmark=$bookmark)" >&2
  fi
}

[ -z "$(git status --porcelain)" ] || fail "working tree is not clean"
git fetch -q --tags origin main
sha=$(git rev-parse HEAD)
[ "$sha" = "$(git rev-parse "${DEPLOY_SHA:-origin/main}")" ] || fail "HEAD is not ${DEPLOY_SHA:-origin/main}"
on_main "$sha" || fail "$sha is not on origin/main"
short=$(git rev-parse --short HEAD)

"${node_run[@]}" npm ci
"${node_run[@]}" npm run check

app_origin=$(grep -m1 '"APP_ORIGIN"' apps/api/wrangler.jsonc | sed -E 's/.*"APP_ORIGIN" *: *"([^"]+)".*/\1/')
[ -n "$app_origin" ] || fail "APP_ORIGIN not found in wrangler.jsonc"

echo "Migrations not yet applied:"
pending=$(remote "${wrangler[@]}" d1 migrations list DB --remote)
echo "$pending"
[ "$dry_run" = 1 ] || plan_rollback "$pending"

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

[ "$dry_run" = 1 ] || trap rollback_hint EXIT
remote "${wrangler[@]}" d1 migrations apply DB --remote
if [ "$dry_run" = 1 ]; then
  echo "[dry-run] would run: npm run build -w @finances/web"
  echo "[dry-run] would run in apps/api: ${wrangler[*]} deploy"
  echo "[dry-run] would confirm the version is live, check $app_origin/webhooks/plaid answers 4xx and tag deploy-<utc>-$short"
  exit 0
fi

"${node_run[@]}" npm run build -w @finances/web

deploy_out=$(cd apps/api && "${wrangler[@]}" deploy 2>&1 | tee /dev/stderr)
version=$(grep -oE 'Current Version ID: *[0-9a-f-]+' <<<"$deploy_out" | awk '{print $NF}' || true)
echo "Version: ${version:-unknown}"

live() {
  [ -z "$version" ] || (cd apps/api && "${wrangler[@]}" deployments status) | grep -q "$version" || return 1
  code=$(curl -sS -o /dev/null -w '%{http_code}' "$app_origin/webhooks/plaid" || echo 000)
  [ "$code" -ge 400 ] && [ "$code" -lt 500 ]
}
healthy=0
for _ in 1 2 3 4 5; do
  if live; then healthy=1; break; fi
  sleep 3
done
[ "$healthy" = 1 ] || exit 1
trap - EXIT

tag="deploy-$(date -u +%Y%m%d-%H%M)-$short"
git tag -a "$tag" -m "Deploy $short${version:+ version $version}"
git push origin "refs/tags/$tag"
echo "Deployed $short. Tag $tag."
