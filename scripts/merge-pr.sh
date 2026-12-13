#!/usr/bin/env bash
set -euo pipefail

usage="usage: scripts/merge-pr.sh [--dry-run] [--owner-approved] <pr-number>"
dry=false
approved=false
pr=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=true ;;
    --owner-approved) approved=true ;;
    -*) echo "$usage" >&2; exit 2 ;;
    *) pr="$arg" ;;
  esac
done
[ -n "$pr" ] || { echo "$usage" >&2; exit 2; }

stage_limit=1200
root="$(git rev-parse --show-toplevel)"
common="$(git rev-parse --path-format=absolute --git-common-dir)"
main_checkout="$(dirname "$common")"
lock="$common/merge-pr.lock"
logdir="$common/merge-logs"
logbase="$logdir/pr-$pr-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$logdir"
exec > >(tee -a "$logbase.log") 2>&1

work=""
head=""
stage_pid=""
watchdog_pid=""
pending_posted=false
succeeded=false
holding_lock=false

status() { gh api -X POST "repos/{owner}/{repo}/statuses/$head" -f state="$1" -f context=local-ci -f description="$2" >/dev/null; }

cleanup() {
  code=$?
  trap - EXIT
  [ -z "$stage_pid" ] || kill -TERM -- "-$stage_pid" 2>/dev/null || true
  [ -z "$watchdog_pid" ] || kill "$watchdog_pid" 2>/dev/null || true
  if $pending_posted && ! $succeeded && ! $dry; then
    status failure "Local CI did not pass" || true
  fi
  if [ -n "$work" ]; then
    git -C "$root" worktree remove --force "$work" 2>/dev/null || rm -rf "$work"
    rm -rf "$work-e2e"
  fi
  ! $holding_lock || rm -rf "$lock"
  [ "$code" -eq 0 ] || echo "Local CI log: $logbase.log" >&2
  exit "$code"
}
trap cleanup EXIT
trap 'exit 143' INT TERM HUP

is_gate_file() {
  local file="$1" name="${1##*/}"
  case "$file" in scripts/* | .githooks/* | .github/*) return 0 ;; esac
  case "$name" in
    .npmrc | .nvmrc | biome.json | knip.json | knip.ts | tsconfig*.json | playwright.config.ts | vite.config.ts | vitest.config.* | wrangler.jsonc) return 0 ;;
  esac
  return 1
}

scripts_block() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(JSON.stringify(JSON.parse(s||"{}").scripts??{})))'; }

gate_files() {
  local base="$1" file
  while IFS= read -r file; do
    if is_gate_file "$file"; then
      echo "$file"
    elif [ "${file##*/}" = "package.json" ]; then
      [ "$(git -C "$root" show "$base:$file" 2>/dev/null | scripts_block)" = "$(git -C "$root" show "$head:$file" 2>/dev/null | scripts_block)" ] || echo "$file (scripts block)"
    fi
  done < <(git -C "$root" diff --name-only "$base" "$head")
}

info=$(gh pr view "$pr" --json headRefOid,isDraft,isCrossRepository,title --jq '.headRefOid, .isDraft, .isCrossRepository, .title')
{ read -r head; read -r draft; read -r fork; read -r title; } <<<"$info"
[ "$draft" = "false" ] || { echo "PR $pr is a draft. Mark it ready first." >&2; exit 1; }
[ "$fork" = "false" ] || { echo "PR $pr comes from a fork. Fork PRs are never merged here." >&2; exit 1; }
[[ "$title" =~ ^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?:\ .+ ]] ||
  { echo "PR title is not a conventional commit: $title" >&2; exit 1; }

git -C "$root" fetch -q origin main "pull/$pr/head"
git -C "$root" cat-file -e "$head^{commit}" 2>/dev/null || { echo "PR $pr head moved while starting. Run again." >&2; exit 1; }
gates="$(gate_files "$(git -C "$root" merge-base origin/main "$head")")"
if [ -n "$gates" ] && ! $approved; then
  printf 'PR %s changes gate files. Rerun with --owner-approved after the owner approves:\n%s\n' "$pr" "$gates" >&2
  exit 1
fi

process_start() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//; s/ *$//' || true; }

lock_is_stale() {
  local line pid started
  if ! line="$(cat "$lock/pid" 2>/dev/null)"; then
    local modified
    modified="$(stat -f %m "$lock" 2>/dev/null)" || return 1
    [ $(($(date +%s) - modified)) -gt 60 ]
    return
  fi
  pid="${line%% *}"
  started="${line#* }"
  kill -0 "$pid" 2>/dev/null || return 0
  [ "$(process_start "$pid")" != "$started" ]
}

until mkdir "$lock" 2>/dev/null; do
  if lock_is_stale; then
    mv "$lock" "$lock.stale.$$" 2>/dev/null && rm -rf "$lock.stale.$$"
    continue
  fi
  echo "Waiting for another merge to finish." >&2
  sleep 10
done
holding_lock=true
echo "$$ $(process_start $$)" >"$lock/pid"

work="$(mktemp -d)"
base="$(git -C "$root" rev-parse origin/main)"
git -C "$root" worktree add -q --detach "$work" "$base"
git -C "$work" -c user.name=local-ci -c user.email=local-ci@localhost merge -q --no-edit "$head" ||
  { echo "PR $pr does not merge cleanly with main. Rebase it." >&2; exit 1; }

nodedir="$(dirname "$(npx -y -p "node@$(cat "$work/.nvmrc")" -- node -p process.execPath)")"
export PATH="$nodedir:$PATH"

! $dry || echo "Dry run: no status posted, no merge."
if ! $dry; then
  status pending "Running check and Playwright"
  pending_posted=true
fi

clone_installs() {
  cmp -s "$work/package-lock.json" "$main_checkout/package-lock.json" || return 1
  node -e '
    const read = (file) => JSON.parse(require("fs").readFileSync(file, "utf8")).packages;
    const wanted = read(process.argv[1]);
    const installed = read(process.argv[2]);
    const missing = Object.entries(wanted).some(([path, pkg]) => path.startsWith("node_modules/") && !pkg.link && !pkg.optional && !pkg.os && !pkg.cpu && installed[path]?.version !== pkg.version);
    process.exit(missing ? 1 : 0);
  ' "$work/package-lock.json" "$main_checkout/node_modules/.package-lock.json" 2>/dev/null || return 1
  local dir
  for dir in "" apps/* packages/*; do
    dir="${dir:+$dir/}"
    [ ! -d "$main_checkout/${dir}node_modules" ] || cp -cR "$main_checkout/${dir}node_modules" "$work/${dir}node_modules" || return 1
  done
  [ "$(cd "$work/node_modules/@finances/core" && pwd -P)" = "$(cd "$work/packages/core" && pwd -P)" ]
}

install_started=$SECONDS
if clone_installs; then
  echo "Cloned node_modules from the main checkout in $((SECONDS - install_started))s."
else
  echo "Cloning unavailable. Running npm ci."
  find "$work" -name node_modules -type d -prune -exec rm -rf {} +
  (cd "$work" && npm ci --no-audit --no-fund >/dev/null)
  echo "npm ci took $((SECONDS - install_started))s."
fi
cp -cR "$work" "$work-e2e"

needs_ios() {
  [ -d "$work/apps/ios/FinancesKit" ] || return 1
  git -C "$root" diff --name-only "$base" "$head" | grep -qE '^(apps/ios|packages/core|packages/bridge)/'
}

run_stage() {
  set +m
  local port=$((20000 + RANDOM % 20000)) check_pid e2e_pid ios_pid="" code=0
  (cd "$work" && npm run check) >"$logbase.check.log" 2>&1 </dev/null &
  check_pid=$!
  (cd "$work-e2e/apps/web" && E2E_PORT="$port" npx playwright test --reporter=line --trace retain-on-failure --output "$logbase.results") >"$logbase.e2e.log" 2>&1 </dev/null &
  e2e_pid=$!
  if needs_ios; then
    (cd "$work" && npm run build:bridge -w @finances/bridge && UPDATE_GOLDEN=1 npm test -w @finances/bridge && cd apps/ios/FinancesKit && swift test) >"$logbase.ios.log" 2>&1 </dev/null &
    ios_pid=$!
  fi
  wait "$check_pid" || { echo "check failed" >&2; code=1; }
  wait "$e2e_pid" || { echo "playwright failed" >&2; code=1; }
  [ -z "$ios_pid" ] || wait "$ios_pid" || { echo "swift test failed" >&2; code=1; }
  return "$code"
}

stage_started=$SECONDS
set -m
run_stage &
stage_pid=$!
set +m
perl -e 'sleep shift; kill "TERM", -$ARGV[0]' "$stage_limit" "$stage_pid" &
watchdog_pid=$!
stage_code=0
wait "$stage_pid" || stage_code=$?
kill "$watchdog_pid" 2>/dev/null || true
stage_pid=""
watchdog_pid=""
echo "Check and Playwright took $((SECONDS - stage_started))s."
if [ "$stage_code" -ne 0 ]; then
  [ "$stage_code" -lt 128 ] || echo "Stage was killed or timed out after ${stage_limit}s." >&2
  for part in check e2e ios; do
    [ -f "$logbase.$part.log" ] || continue
    echo "--- $part (last lines) ---" >&2
    tail -n 25 "$logbase.$part.log" >&2
  done
  echo "Local CI failed. Not merging. Playwright traces: $logbase.results" >&2
  exit 1
fi

if $dry; then
  succeeded=true
  echo "Dry run passed. Would merge PR $pr at $head."
  exit 0
fi
git -C "$root" fetch -q origin main
[ "$(git -C "$root" rev-parse origin/main)" = "$base" ] || { echo "main moved during the run. Run again." >&2; exit 1; }
status success "Check and Playwright passed on the merge with main"
succeeded=true
gh pr merge "$pr" --squash --match-head-commit "$head"
