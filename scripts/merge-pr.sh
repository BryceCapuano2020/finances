#!/usr/bin/env bash
set -euo pipefail

usage="usage: scripts/merge-pr.sh [--dry-run] [--owner-approved] <pr-number>..."
dry=false
approved=false
prs=()
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=true ;;
    --owner-approved) approved=true ;;
    -*) echo "$usage" >&2; exit 2 ;;
    *) prs+=("$arg") ;;
  esac
done
[ ${#prs[@]} -gt 0 ] || { echo "$usage" >&2; exit 2; }

stage_limit=1200
root="$(git rev-parse --show-toplevel)"
common="$(git rev-parse --path-format=absolute --git-common-dir)"
main_checkout="$(dirname "$common")"
lock="$common/merge-pr.lock"
logdir="$common/merge-logs"
logmain="$logdir/pr-$(IFS=-; echo "${prs[*]}")-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$logdir"
exec > >(tee -a "$logmain.log") 2>&1

heads=()
failed_prs=""
work=""
stage_pid=""
watchdog_pid=""
pending=" "
installed_lock=""
attempt=0
holding_lock=false

status() { gh api -X POST "repos/{owner}/{repo}/statuses/$1" -f state="$2" -f context=local-ci -f description="$3" >/dev/null; }

resolve() {
  pending="${pending// $1 / }"
  [ "$2" = merged ] || $dry || status "$1" "$2" "$3" || true
}

cleanup() {
  code=$?
  trap - EXIT
  [ -z "$stage_pid" ] || kill -TERM -- "-$stage_pid" 2>/dev/null || true
  [ -z "$watchdog_pid" ] || kill "$watchdog_pid" 2>/dev/null || true
  local head
  for head in $pending; do resolve "$head" failure "Local CI did not pass"; done
  if [ -n "$work" ]; then
    git -C "$root" worktree remove --force "$work" 2>/dev/null || rm -rf "$work"
    rm -rf "$work-e2e"
  fi
  ! $holding_lock || rm -rf "$lock"
  [ "$code" -eq 0 ] || echo "Local CI log: $logmain.log" >&2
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
  local base="$1" head="$2" file
  while IFS= read -r file; do
    if is_gate_file "$file"; then
      echo "$file"
    elif [ "${file##*/}" = "package.json" ]; then
      [ "$(git -C "$root" show "$base:$file" 2>/dev/null | scripts_block)" = "$(git -C "$root" show "$head:$file" 2>/dev/null | scripts_block)" ] || echo "$file (scripts block)"
    fi
  done < <(git -C "$root" diff --name-only "$base" "$head")
}

refs=()
for pr in "${prs[@]}"; do
  info=$(gh pr view "$pr" --json headRefOid,isDraft,isCrossRepository,title --jq '.headRefOid, .isDraft, .isCrossRepository, .title')
  { read -r head; read -r draft; read -r fork; read -r title; } <<<"$info"
  [ "$draft" = "false" ] || { echo "PR $pr is a draft. Mark it ready first." >&2; exit 1; }
  [ "$fork" = "false" ] || { echo "PR $pr comes from a fork. Fork PRs are never merged here." >&2; exit 1; }
  [[ "$title" =~ ^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?:\ .+ ]] ||
    { echo "PR $pr title is not a conventional commit: $title" >&2; exit 1; }
  heads+=("$head")
  refs+=("pull/$pr/head")
done

git -C "$root" fetch -q origin main "${refs[@]}"
queue=()
for i in "${!prs[@]}"; do
  pr="${prs[$i]}"
  head="${heads[$i]}"
  git -C "$root" cat-file -e "$head^{commit}" 2>/dev/null || { echo "PR $pr head moved while starting. Run again." >&2; exit 1; }
  gates="$(gate_files "$(git -C "$root" merge-base origin/main "$head")" "$head")"
  if [ -n "$gates" ] && ! $approved; then
    printf 'PR %s changes gate files. Rerun with --owner-approved after the owner approves:\n%s\n' "$pr" "$gates" >&2
    exit 1
  fi
  if git -C "$root" merge-tree --write-tree origin/main "$head" >/dev/null 2>&1; then
    queue+=("$i")
  else
    echo "PR $pr does not merge cleanly with main. Rebase it." >&2
    failed_prs="$failed_prs $pr"
  fi
done
[ ${#queue[@]} -gt 0 ] || { echo "Not merged:$failed_prs" >&2; exit 1; }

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
git -C "$root" worktree add -q --detach "$work" origin/main
nodedir="$(dirname "$(npx -y -p "node@$(cat "$work/.nvmrc")" -- node -p process.execPath)")"
export PATH="$nodedir:$PATH"

if $dry; then
  echo "Dry run: no status posted, no merge."
else
  for i in "${queue[@]}"; do status "${heads[$i]}" pending "Running check and Playwright"; done
fi
for i in "${queue[@]}"; do pending="$pending${heads[$i]} "; done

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

install() {
  local lockhash started=$SECONDS
  lockhash="$(git -C "$work" hash-object package-lock.json)"
  [ "$lockhash" != "$installed_lock" ] || return 0
  find "$work" -name node_modules -type d -prune -exec rm -rf {} +
  if clone_installs; then
    echo "Cloned node_modules from the main checkout in $((SECONDS - started))s."
  else
    find "$work" -name node_modules -type d -prune -exec rm -rf {} +
    (cd "$work" && npm ci --no-audit --no-fund >/dev/null)
    echo "npm ci took $((SECONDS - started))s."
  fi
  installed_lock="$lockhash"
}

stack() {
  local i
  kept=()
  git -C "$root" fetch -q origin main
  base="$(git -C "$root" rev-parse origin/main)"
  git -C "$work" checkout -q --force --detach "$base"
  git -C "$work" clean -qfdx -e node_modules
  for i in "$@"; do
    if git -C "$work" -c user.name=local-ci -c user.email=local-ci@localhost merge -q --no-edit "${heads[$i]}" >/dev/null 2>&1; then
      kept+=("$i")
    else
      git -C "$work" merge --abort
      echo "PR ${prs[$i]} does not merge cleanly with main and the PRs before it. Rebase it." >&2
      failed_prs="$failed_prs ${prs[$i]}"
      resolve "${heads[$i]}" failure "Does not merge cleanly. Rebase it."
    fi
  done
}

needs_ios() {
  [ -d "$work/apps/ios/FinancesKit" ] || return 1
  git -C "$work" diff --name-only "$base" HEAD | grep -qE '^(apps/ios|packages/core|packages/bridge)/'
}

check_part() { cd "$work" && npm run check; }
e2e_part() { cd "$work-e2e/apps/web" && E2E_PORT="$1" npx playwright test --reporter=line --retries=1 --max-failures=10 --trace retain-on-failure --output "$logbase.results"; }
ios_part() { cd "$work" && npm run build:bridge -w @finances/bridge && UPDATE_GOLDEN=1 npm test -w @finances/bridge && cd apps/ios/FinancesKit && swift test; }

failed_files() { awk '/^ +[0-9]+ failed/ { on = 1; next } on && /^ +[0-9]+ / { on = 0 } on && /›/' "$1" | grep -oE 'e2e/[^:]+\.e2e\.ts' | sort -u; }

blame_passes() {
  local log="$1" file present=()
  shift
  for file in "$@"; do [ ! -f "$work/apps/web/$file" ] || present+=("$file"); done
  [ ${#present[@]} -gt 0 ] || return 0
  (cd "$work/apps/web" && E2E_PORT=$((20000 + RANDOM % 20000)) npx playwright test --reporter=line --retries=1 "${present[@]}") >"$log" 2>&1 </dev/null
}

part() {
  local name="$1"
  shift
  ("$@") >"$logbase.$name.log" 2>&1 </dev/null && return
  echo "$name" >>"$logbase.failed"
  [ "$name" = e2e ] || kill -TERM 0
}

run_stage() {
  set +m
  part check check_part &
  part e2e e2e_part $((20000 + RANDOM % 20000)) &
  ! needs_ios || part ios ios_part &
  wait
}

stage() {
  attempt=$((attempt + 1))
  logbase="$logmain-try$attempt"
  install
  rm -rf "$work-e2e"
  cp -cR "$work" "$work-e2e"
  local started=$SECONDS code=0
  set -m
  run_stage &
  stage_pid=$!
  set +m
  perl -e 'sleep shift; kill "TERM", -$ARGV[0]' "$stage_limit" "$stage_pid" &
  watchdog_pid=$!
  wait "$stage_pid" || code=$?
  kill "$watchdog_pid" 2>/dev/null || true
  stage_pid=""
  watchdog_pid=""
  echo "Check and Playwright took $((SECONDS - started))s."
  awk '/^ +[0-9]+ flaky/ { on = 1; print "Flaky, fix these:"; next } on && /^ +[0-9]+ / { on = 0 } on && /›/' "$logbase.e2e.log" 2>/dev/null || true
  if [ -f "$logbase.failed" ]; then
    echo "Failed: $(tr "\n" " " <"$logbase.failed")" >&2
  elif [ "$code" -ne 0 ]; then
    echo "Stage was killed or timed out after ${stage_limit}s." >&2
  else
    return 0
  fi
  local name
  for name in check e2e ios; do
    [ -f "$logbase.$name.log" ] || continue
    echo "--- $name (last lines) ---" >&2
    tail -n 25 "$logbase.$name.log" >&2
  done
  echo "Playwright traces: $logbase.results" >&2
  return 1
}

merge_kept() {
  local i tries
  git -C "$root" fetch -q origin main
  if [ "$(git -C "$root" rev-parse origin/main)" != "$base" ]; then
    git -C "$work" -c user.name=local-ci -c user.email=local-ci@localhost merge -q --no-edit origin/main >/dev/null 2>&1 ||
      { git -C "$work" merge --abort; echo "main moved and no longer merges cleanly with the batch. Testing again." >&2; return 1; }
    echo "main moved during the run and still merges cleanly. Merging."
  fi
  for i in "$@"; do
    status "${heads[$i]}" success "Check and Playwright passed on the merge with main"
    resolve "${heads[$i]}" merged
    tries=0
    until gh pr merge "${prs[$i]}" --squash --match-head-commit "${heads[$i]}"; do
      tries=$((tries + 1))
      [ "$tries" -lt 3 ] || { echo "GitHub would not merge PR ${prs[$i]}." >&2; failed_prs="$failed_prs ${prs[$i]}"; break; }
      sleep 5
    done
  done
}

land() {
  [ $# -gt 0 ] || return 0
  stack "$@"
  [ ${#kept[@]} -gt 0 ] || return 0
  local list=("${kept[@]}") names i
  names="$(for i in "${list[@]}"; do printf '#%s ' "${prs[$i]}"; done)"
  echo "Testing ${names% } on main."
  if stage; then
    if $dry; then
      for i in "${list[@]}"; do resolve "${heads[$i]}" merged; done
      echo "Dry run passed. Would merge ${names% }."
      return 0
    fi
    merge_kept "${list[@]}" || land "${list[@]}"
    return 0
  fi
  if [ ${#list[@]} -eq 1 ]; then
    failed_prs="$failed_prs ${prs[${list[0]}]}"
    resolve "${heads[${list[0]}]}" failure "Local CI did not pass"
    echo "PR ${prs[${list[0]}]} fails local CI. Not merging it." >&2
    return 0
  fi
  local files=""
  if [ "$(cat "$logbase.failed" 2>/dev/null)" = e2e ] && ! grep -q "stopped early" "$logbase.e2e.log"; then
    files="$(failed_files "$logbase.e2e.log" | tr '\n' ' ')"
  fi
  if [ -z "$files" ]; then
    echo "Batch failed. Testing each PR alone."
    for i in "${list[@]}"; do land "$i"; done
    return 0
  fi
  echo "Batch failed only in ${files% }. Running those files against each PR alone."
  local rest=() blamed=false
  for i in "${list[@]}"; do
    stack "$i"
    install
    # shellcheck disable=SC2086
    if blame_passes "$logmain-blame-${prs[$i]}.log" $files; then
      rest+=("$i")
    else
      blamed=true
      failed_prs="$failed_prs ${prs[$i]}"
      resolve "${heads[$i]}" failure "Fails ${files% }"
      echo "PR ${prs[$i]} fails ${files% }. Not merging it. Log: $logmain-blame-${prs[$i]}.log" >&2
    fi
  done
  if ! $blamed; then
    echo "No PR fails those files alone. Testing each PR alone."
    for i in "${list[@]}"; do land "$i"; done
    return 0
  fi
  [ ${#rest[@]} -gt 0 ] || return 0
  stack "${rest[@]}"
  [ ${#kept[@]} -gt 0 ] || return 0
  names="$(for i in "${kept[@]}"; do printf '#%s ' "${prs[$i]}"; done)"
  if $dry; then
    for i in "${kept[@]}"; do resolve "${heads[$i]}" merged; done
    echo "Dry run: the rest passed everything else in the batch. Would merge ${names% }."
    return 0
  fi
  merge_kept "${kept[@]}" || land "${kept[@]}"
}

land "${queue[@]}"
[ -z "$failed_prs" ] || { echo "Not merged:$failed_prs" >&2; exit 1; }
