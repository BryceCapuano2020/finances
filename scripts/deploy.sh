#!/usr/bin/env bash
set -euo pipefail

assume_yes=0
dry_run=0
for arg in "$@"; do
  case "$arg" in
    --yes) assume_yes=1 ;;
    --dry-run) dry_run=1 ;;
    *) echo "usage: [DEPLOY_SHA=<tested sha on main>] [OVER_LIVE=<live version>] scripts/deploy.sh [--yes] [--dry-run]" >&2; exit 2 ;;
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
deploy_tags() { git for-each-ref --sort=-creatordate --format='%(refname:short) %(contents:subject)' 'refs/tags/deploy-*'; }

live_version() {
  local status
  status=$(cd "$root/apps/api" && "${wrangler[@]}" deployments status --json) || return 1
  ${node_run[@]+"${node_run[@]}"} node -e '
    const { versions } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    console.log(versions.find((v) => v.percentage === 100).version_id);
  ' <<<"$status"
}

live_survives_new_rows() {
  local live
  live=$(deploy_tags | awk -v v="$before" '$(NF-1) == "version" && $NF == v && !found { print $1; found = 1 }')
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
  local now logged="$undo" database=1
  now=$(live_version) || now=""
  [ "$undo" = "worker and database" ] || database=0
  if [ "$uploading" = 0 ] || [ "$now" = "$before" ]; then
    if [ "$database" = 1 ]; then logged="database"; else logged="nothing"; fi
  fi
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $sha failed, roll back: $logged ($effect)" >>"$log"
  echo "Deploy did not finish. Roll back: $logged ($effect)" >&2
  if [ "$uploading" = 0 ] || [ "$now" = "$before" ]; then
    echo "  This release did not replace the app, so do not roll the app back. Live version: ${now:-unreadable}." >&2
  else
    [ -n "$now" ] || echo "  Cannot read the live version. Run the next line only if the app is no longer version $before." >&2
    echo "  (cd apps/api && npx wrangler rollback $before)" >&2
  fi
  if [ "$database" = 0 ]; then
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

if [ "$dry_run" = 1 ]; then
  remote "${wrangler[@]}" deployments status --json
else
  before=$(live_version) || fail "cannot read the live version, so nothing was changed"
  read -r tag _ _ _ tagged <<<"$(deploy_tags | head -n1)"
  if [ -n "$tag" ] && [ "$tagged" != "$before" ] && [ "${OVER_LIVE:-}" != "$before" ]; then
    fail "the live app is version $before, not ${tagged:-a known version} from $tag, so nothing was changed: check why, then rerun with OVER_LIVE=$before"
  fi
fi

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

uploading=0
[ "$dry_run" = 1 ] || trap rollback_hint EXIT
remote "${wrangler[@]}" d1 migrations apply DB --remote
if [ "$dry_run" = 1 ]; then
  echo "[dry-run] would run: npm run build -w @finances/web"
  echo "[dry-run] would run in apps/api: ${wrangler[*]} deploy"
  echo "[dry-run] would confirm the version is live, check $app_origin/webhooks/plaid answers 4xx and tag deploy-<utc>-$short"
  exit 0
fi

"${node_run[@]}" npm run build -w @finances/web

now=$(live_version) || fail "cannot read the live version, so the app was not replaced"
[ "$now" = "$before" ] || fail "the live app changed from $before to $now during this release, so it was not replaced"
uploading=1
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
[ -n "$version" ] || version=$(live_version) || version=""

tag="deploy-$(date -u +%Y%m%d-%H%M)-$short"
git tag -a "$tag" -m "Deploy $short${version:+ version $version}"
git push origin "refs/tags/$tag"
echo "Deployed $short. Tag $tag."
