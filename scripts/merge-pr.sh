#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
. "$here/cloud-run.sh"

usage="usage: scripts/merge-pr.sh [--dry-run] <pr-number>... | [--dry-run] --ready"
dry=false
ready=false
prs=()
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry=true ;;
    --owner-approved) ;;
    --ready) ready=true ;;
    -*) echo "$usage" >&2; exit 2 ;;
    *) prs+=("$arg") ;;
  esac
done
if $ready; then
  [ ${#prs[@]} -eq 0 ] || { echo "--ready takes no PR numbers." >&2; exit 2; }
  if [ -z "${MERGE_PR_STATE:-}" ]; then
    MERGE_PR_STATE="$(mktemp -d)"
    export MERGE_PR_STATE
    trap 'rm -rf "$MERGE_PR_STATE"' EXIT
    touch "$MERGE_PR_STATE/tried"
    main_scripts() { git fetch -q origin main && git rev-parse origin/main:scripts; }
    started_with="$(main_scripts || true)"
    while :; do
      rm -f "$MERGE_PR_STATE/merged" "$MERGE_PR_STATE/changed"
      code=0
      "$0" "$@" || code=$?
      [ "$code" -ne 70 ] || exit 70
      [ "$code" -ne 71 ] || exit 71
      [ "$code" -lt 128 ] && { [ -s "$MERGE_PR_STATE/merged" ] || [ -e "$MERGE_PR_STATE/changed" ]; } || exit "$code"
      if [ "$(main_scripts || echo "$started_with")" != "$started_with" ]; then
        echo "The scripts changed on main, so this run stops. Start it again to use the new ones."
        exit 75
      fi
      echo "Looking for more ready PRs."
    done
  fi
  open_prs="$(gh api --paginate 'repos/{owner}/{repo}/pulls?state=open&base=main&per_page=100' --jq '.[] | select((.draft | not) and ([.labels[].name] | index("needs-lead") | not)) | .number' | sort -n | tr '\n' ' ')"
  read -ra prs <<<"$open_prs"
  [ ${#prs[@]} -gt 0 ] || { echo "No open PRs are ready."; exit 0; }
fi
[ ${#prs[@]} -gt 0 ] || { echo "$usage" >&2; exit 2; }

stage_limit=1800
audit_limit=1800
stage_took=0
load_wait_limit=900
root="$(git rev-parse --show-toplevel)"
common="$(git rev-parse --path-format=absolute --git-common-dir)"
main_checkout="$(dirname "$common")"
lock="$common/merge-pr.lock"
logdir="$common/merge-logs"
verify_repo=BryceCapuano2020/finances-verify
verify_dir="${VERIFY_DIR:-$common/finances-verify}"
if $ready; then logname=ready; else logname="$(IFS=-; echo "${prs[*]}")"; fi
logmain="$logdir/pr-$logname-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$logdir"
exec > >(tee -a "$logmain.log") 2>&1

heads=()
titles=()
failed_prs=""
retry_flaky=true
e2e_only=false
e2e_workers="${MERGE_E2E_WORKERS:-3}"
work=""
stage_pid=""
watchdog_pid=""
pending=" "
installed_lock=""
attempt=0
holding_lock=false
holding_remote=false
remote_lock_ttl="${MERGE_LOCK_TTL:-600}"
heartbeat_pid=""
merge_id="${MERGE_HOST:-$(hostname)}-$$-$(date +%s)"
shadow_branch=""
shadowed_sha=""
cloud_only_holdouts=false

copy_tree() {
  cp -cR "$1" "$2" 2>/dev/null || { rm -rf "$2"; cp -R "$1" "$2"; }
}

verdict_note() {
  local i
  for i in "${!heads[@]}"; do
    [ "${heads[$i]}" != "$1" ] || case "${verdicts[$i]:-none}" in none) ;; *) printf 'Verdict %s. ' "${verdicts[$i]}" ;; esac
  done
}

status() { local note; note="$(verdict_note "$1")$3"; gh api -X POST "repos/{owner}/{repo}/statuses/$1" -f state="$2" -f context=local-ci -f description="${note:0:140}" >/dev/null 2>&1 || true; }

merged_head() { local out; ! out="$(gh api "repos/{owner}/{repo}/pulls/$1" --jq 'select(.merged) | .head.sha' 2>/dev/null)" || printf '%s' "$out"; }

merged_elsewhere() {
  local i
  for i in "${!heads[@]}"; do
    [ "${heads[$i]}" != "$1" ] || { [ "$(merged_head "${prs[$i]}")" = "$1" ]; return; }
  done
  return 1
}

resolve() {
  local state="$2" note="${3:-}"
  pending="${pending// $1 / }"
  [ "$state" != merged ] && ! $dry || return 0
  if [ "$state" = failure ] && merged_elsewhere "$1"; then
    note="Merged elsewhere before this run failed"
  fi
  status "$1" "$state" "$note" || true
}

stop_strays() { pkill -f -- "$1-e2e" 2>/dev/null || true; }
cleanup() {
  code=$?
  trap - EXIT
  [ -z "$stage_pid" ] || kill -TERM -- "-$stage_pid" 2>/dev/null || true
  [ -z "$watchdog_pid" ] || kill -KILL "$watchdog_pid" 2>/dev/null || true
  local head
  for head in $pending; do resolve "$head" failure "Local CI did not pass"; done
  if [ -n "$work" ]; then
    stop_strays "$work"
    git -C "$root" worktree remove --force "$work" 2>/dev/null || rm -rf "$work"
    rm -rf "$work-e2e" "$work-e2e2" "$work-main"
  fi
  [ -z "$heartbeat_pid" ] || { kill "$heartbeat_pid" 2>/dev/null || true; rm -rf "$verify_dir.beat-$$"; }
  ! $holding_remote || release_remote_lock
  ! $holding_lock || rm -rf "$lock"
  [ "$code" -eq 0 ] || echo "Local CI log: $logmain.log" >&2
  exit "$code"
}
trap cleanup EXIT
trap 'exit 143' INT TERM HUP

is_gate_file() {
  local file="$1" name="${1##*/}"
  case "$file" in scripts/* | docs/lanes/* | .githooks/* | .github/*) return 0 ;; esac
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
  done < <(git -C "$root" diff --no-renames --name-only "$base" "$head")
}

budget_files='^packages/core/src/telemetry/tiers\.ts$'
test_files=('*.test.ts' '*.test.tsx' '*.e2e.ts')

test_count() { git -C "$root" grep -hcE '^[[:space:]]*(test|it)(\.each\(.*\))?\(' "$1" -- "${test_files[@]}" | awk '{ s += $1 } END { print s + 0 }'; }

weakened_tests() {
  local base="$1" head="$2" before after diff f
  git -C "$root" diff --no-renames --name-only "$base" "$head" | grep -E "$budget_files" | while read -r f; do
    ! git -C "$root" diff -U0 "$base" "$head" -- "$f" | grep -qE '^-[^-]' || echo "$f changes action budgets"
  done
  diff="$(git -C "$root" diff -U0 "$base" "$head" -- "${test_files[@]}")"
  grep -E '^\+[^+].*\.(skip|only|fixme)\((["'\''`]|true|\))' <<<"$diff" | sed 's/^/adds skip or only: /'
  awk '
    function key(line) { line = substr(line, 2); gsub(/[0-9][0-9_.]*/, "#", line); return line }
    function first_change(old, new,    a, b, n, i) {
      n = split(old, a, /[^0-9_.]+/); split(new, b, /[^0-9_.]+/)
      for (i = 1; i <= n; i++) if (a[i] != b[i]) { gsub(/_/, "", a[i]); gsub(/_/, "", b[i]); return b[i] - a[i] }
      return 0
    }
    tolower($0) !~ /budget|limit|cap|tolerance|threshold|timeout|_ms|known_over|tobelessthan|tobegreaterthan|tobecloseto|"[a-z]+\.[a-z-]+": *[0-9]/ { next }
    /^-[^-]/ && /[0-9]/ { removed[key($0)] = $0; next }
    /^\+[^+]/ && /[0-9]/ && (key($0) in removed) {
      delta = first_change(removed[key($0)], $0)
      if (tolower($0) ~ /tobegreaterthan/ ? delta < 0 : delta > 0) print "loosens a budget: " removed[key($0)] " -> " $0
    }
  ' <<<"$diff"
  before="$(test_count "$base")"
  after="$(test_count "$head")"
  [ "$after" -ge "$before" ] || echo "test count drops from $before to $after"
}


sync_verify() {
  if [ -d "$verify_dir/.git" ]; then git -C "$verify_dir" pull -q --ff-only; else gh repo clone "$verify_repo" "$verify_dir" -- -q; fi >/dev/null 2>&1 ||
    echo "Could not sync $verify_repo. Using local verdicts and holdouts only." >&2
}

holdout_dir() { if [ -d "$verify_dir/holdout/$1" ]; then echo "$verify_dir/holdout/$1"; else echo "$common/holdout/$1"; fi; }

verdict_of() {
  local file="$logdir/verdicts/$1.md"
  [ -f "$file" ] || file="$verify_dir/verdicts/$1.md"
  [ -f "$file" ] || { echo none; return; }
  sed -nE 's/^Verdict: (PASS|FAIL)$/\1/p' "$file" | head -n 1 | grep . || echo unreadable
}

feature_of() {
  local pr="$1"
  gh api "repos/{owner}/{repo}/pulls/$pr" --jq '([.labels[].name | select(startswith("feature:")) | ltrimstr("feature:")] + [(.body // "") | scan("(?m)^Feature: *([a-z0-9-]+)") | .[0]]) | unique | .[]'
}

reviewed_features() {
  local file name
  for file in "$verify_dir/verdicts/$1".*.done; do
    [ -f "$file" ] || continue
    name="${file##*/"$1".}"
    name="${name%.done}"
    ! ls "$(holdout_dir "$name")/"*.e2e.ts >/dev/null 2>&1 || echo "$name"
  done
}

skip() { echo "$2" >&2; failed_prs="$failed_prs $1"; }

read_open() {
  open_list="$(gh api --paginate 'repos/{owner}/{repo}/pulls?state=open&per_page=100' --jq '.[] | "\(.number) \(.head.sha) \(.draft) \([.labels[].name] | index("needs-lead") != null)"')" || open_list=unread
}

held_below() {
  local number head draft waiting held
  why=""
  [ "$open_list" != unread ] || { why="cannot be checked, since the open PRs cannot be read. Left out until the next round"; return 0; }
  while read -r number head draft waiting; do
    [ -n "$number" ] && [ "$number" != "${prs[$1]}" ] || continue
    git -C "$root" merge-base --is-ancestor "$head" "${heads[$1]}" 2>/dev/null || continue
    if [ "$waiting" = true ]; then held="is labelled needs-lead"
    elif [ "$draft" = true ]; then held="is a draft"
    elif [ "$(verdict_of "$head")" = FAIL ]; then held="has a FAIL at ${head:0:7}"
    else continue; fi
    ! git -C "$root" merge-base --is-ancestor "$head" origin/main || continue
    [ "$(git -C "$root" merge-tree --write-tree origin/main "$head" 2>/dev/null)" != "$(git -C "$root" rev-parse 'origin/main^{tree}')" ] || continue
    why="contains PR $number, which $held. Left out"
    return 0
  done <<<"$open_list"
}

failed_tests() {
  perl -ne 's/\e\[[0-9;]*m//g;
    if (/^ +\d+\) (\[.*)/) { print "$1\n" }
    elsif (/^ FAIL +(.+)/) { push @p, $1 }
    elsif (m{^npm error location .*/((?:apps|packages)/[^/\s]+)$}) { print "$1/$_\n" for @p; @p = () }
    END { print "$_\n" for @p }' "$@" 2>/dev/null | sort -u || true
}

screen_of() {
  case "$1" in cash-flow* | cashflow*) echo "cash flow"; return 0 ;; esac
  case "${1%%-*}" in
    account | accounts) echo accounts ;;
    bill | bills) echo bills ;;
    categories | category) echo categories ;;
    rule | rules) echo rules ;;
    transaction | transactions) echo transactions ;;
    activity | agents | budget | connections | overview | review | schedule | settings | spending | wealth) echo "${1%%-*}" ;;
  esac
}

hidden_note() {
  local i name names screens
  names="$(grep -oE 'holdout/[^/,]+/' <<<"${2:-}" | cut -d/ -f2 || true)"
  if [ -z "$names" ]; then
    for i in ${prs[@]+"${!prs[@]}"}; do
      [ "${prs[$i]}" != "$1" ] || names="${features[$i]-}"
    done
  fi
  screens="$(for name in $names; do screen_of "$name"; done | sort -u | paste -sd, - | sed 's/,/, /g')"
  printf 'a hidden check failed%s' "${screens:+ (screen: $screens)}"
}

report_fail() {
  local pr="$1" head="$2" detail="$3" tests="" earlier="" all hidden="" shown merged
  $dry && return 0
  all="$(failed_tests "${@:4}")"
  tests="$(head -n 8 <<<"$all")"
  [ ! -f "$verify_dir/verdicts/$head.md" ] || earlier="$(sed '1s/^Verdict: PASS/Earlier verdict: PASS/' "$verify_dir/verdicts/$head.md")" || true
  mkdir -p "$logdir/verdicts"
  {
    echo "Verdict: FAIL"
    echo
    echo "Merge run on main $(git -C "$root" rev-parse --short origin/main): $detail"
    [ -z "$tests" ] || printf '\n%s\n' "$tests"
    [ -z "$earlier" ] || printf '\n%s\n' "$earlier"
  } >"$logdir/verdicts/$head.md"
  if [ -d "$verify_dir/.git" ]; then
    { mkdir -p "$verify_dir/verdicts" && cp "$logdir/verdicts/$head.md" "$verify_dir/verdicts/$head.md" && git -C "$verify_dir" add "verdicts/$head.md" && git -C "$verify_dir" commit -qm "merge run: #$pr fails" && git -C "$verify_dir" pull -q --rebase && git -C "$verify_dir" push -q; } >/dev/null 2>&1 ||
      echo "Could not push the FAIL verdict for #$pr." >&2
  fi
  ! grep -q 'holdout/' <<<"$all" || hidden="$(hidden_note "$pr" "$all")"
  shown="$(printf '%s\n%s\n' "$(grep -v 'holdout/' <<<"$all" | head -n 8)" "$hidden" | grep . || echo "see the merge log")"
  gh api "repos/{owner}/{repo}/issues/$pr/comments" -f body="Verifier FAIL at ${head:0:7}: merge run on main. $detail Failing tests:
$(sed 's/^/- /' <<<"$shown")
Rebase onto main, fix with a failing test first, and run these files before pushing." >/dev/null 2>&1 || echo "Could not comment on #$pr." >&2
  merged="$(merged_head "$pr")"
  [ -z "$merged" ] || raise_merged "$pr" "$head" "$merged" "${@:4}"
}

raise_merged() {
  local pr="$1" head="$2" merged="$3" title files all body open hidden=""
  title="merged PR #$pr fails its merge test"
  all="$(failed_tests "${@:4}")"
  files="$(grep -v 'holdout/' <<<"$all" | grep -oE '[A-Za-z0-9_./-]+\.(test|spec|e2e)\.tsx?' | sort -u || true)"
  ! grep -q 'holdout/' <<<"$all" || hidden="$(hidden_note "$pr" "$all")"
  body="PR #$pr merged elsewhere before this merge run failed it. Head $head, main $(git -C "$root" rev-parse --short origin/main). Merged head $merged. Failing files:
$(printf '%s\n%s\n' "$files" "$hidden" | grep . | sed 's/^/- /' || echo "- see the merge log")"
  open="$(gh api --paginate 'repos/{owner}/{repo}/issues?state=open&per_page=100' --jq ".[] | select(.title == \"$title\") | .number" 2>/dev/null | head -n 1)" || open=""
  if [ -n "$open" ]; then
    gh api "repos/{owner}/{repo}/issues/$open/comments" -f body="$body"
  else
    gh api "repos/{owner}/{repo}/issues" -f title="$title" -f body="$body" -f 'labels[]=needs-lead'
  fi >/dev/null 2>&1 || echo "Could not raise an issue for merged PR #$pr." >&2
}

ran_out() {
  local log
  [ -f "$logbase.timeout" ] && [ ! -s "$logbase.failed" ] || return 1
  ! perl -pe 's/\e\[[0-9;]*m//g' "$logbase.check.log" 2>/dev/null | grep -qE 'error TS[0-9]+|^Found [0-9]+ errors?\.' || return 1
  grep -q '^Passed alone: ' "$logbase.check.log" 2>/dev/null || [ -z "$(failed_tests "$logbase.check.log")" ] || return 1
  [ -z "$(failed_tests "$logbase.holdout.log")" ] || return 1
  for log in "$logbase.e2e1.log" "$logbase.e2e2.log"; do
    if grep -qE '^ +[0-9]+ passed' "$log" 2>/dev/null && ! grep -qE '^ +[0-9]+ failed' "$log"; then continue; fi
    ! perl -pe 's/\e\[[0-9;]*[A-Za-z]//g' "$log" 2>/dev/null | grep -qE '^ +[0-9]+\) \[' || return 1
  done
}

out_of_time() {
  local pr="$1" head="$2" note said
  note="Out of time at ${head:0:7}:"
  ! $dry || return 0
  said="$(gh api --paginate "repos/{owner}/{repo}/issues/$pr/comments?per_page=100" --jq '.[].body' 2>/dev/null)" || { echo "Could not read the comments on #$pr." >&2; return 0; }
  if grep -qF "$note" <<<"$said"; then
    gh api -X POST "repos/{owner}/{repo}/issues/$pr/labels" -f 'labels[]=needs-lead' >/dev/null 2>&1 || true
    note="Needs lead: out of time twice at ${head:0:7}."
  fi
  gh api "repos/{owner}/{repo}/issues/$pr/comments" -f body="$note the merge run did not finish inside its time limit and no test failed. The PASS stands." >/dev/null 2>&1 || echo "Could not comment on #$pr." >&2
}

held_by_github() {
  if ! $cloud_down && ! grep -q '^\.github/' <<<"$4" && hold_for_cloud "$1" "$2" "$3"; then return 0; fi
  touches_ios <<<"$4" && hold_for_cloud "$1" "$2" "$SECONDS" ios.yml
}
hold_for_cloud() {
  local pr="$1" head="$2" workflow="${4:-ci.yml}" run="cloud run" state tests="" note
  state="$(cloud_settled "$head" pull_request "$3" "$workflow")"
  [ "$state" != pass ] || return 1
  if [ "$workflow" = ios.yml ]; then
    run="iPhone run"
  elif [ "$state" = unreadable ]; then
    echo "WARNING: cannot read GitHub's runs, so PR $pr is not held for its cloud run. The full run here decides."
    return 1
  elif [ -f "$verify_dir/shadow/off" ]; then
    echo "WARNING: shadow/off is set, so PR $pr is not held. Its cloud run: $state."
    return 1
  fi
  case "$state" in
    red*) [ "$workflow" = ios.yml ] || tests="$(cloud_failed_tests "$head" pull_request | paste -sd ';' - || true)"; note="failed in ${state#red }${tests:+: $tests}" ;;
    late) note="is still running" ;;
    unreadable) note="cannot be read right now" ;;
    *) note="is missing or incomplete. Push again, or close and reopen the PR, to start one" ;;
  esac
  skip "$pr" "PR $pr is held: its $run at ${head:0:7} $note."
  case "$dry:$state" in true:* | *:late | *:unreadable) ;; *)
    case "$workflow:$state" in ci.yml:* | ios.yml:red*) status "$head" failure "Held: the $run ${note:0:80}" ;; esac
    gh api --paginate "repos/{owner}/{repo}/issues/$pr/comments?per_page=100" --jq '.[].body' 2>/dev/null | grep -qF "Held at ${head:0:7}:" ||
      gh api "repos/{owner}/{repo}/issues/$pr/comments" -f body="Held at ${head:0:7}: the $run $note." >/dev/null 2>&1 || true ;;
  esac
}

sync_verify
refs=()
verdicts=()
features=()
checked=()
for pr in "${prs[@]}"; do
  info=$(gh api "repos/{owner}/{repo}/pulls/$pr" --jq '.head.sha, .draft, (.head.repo.full_name != .base.repo.full_name), ([.labels[].name] | index("needs-lead") != null), .title')
  { read -r head; read -r draft; read -r fork; read -r waiting; read -r title; } <<<"$info"
  [ "$draft" = "false" ] || { skip "$pr" "PR $pr is a draft. Mark it ready first."; continue; }
  [ "$fork" = "false" ] || { skip "$pr" "PR $pr comes from a fork. Fork PRs are never merged here."; continue; }
  [ "$waiting" = "false" ] || { skip "$pr" "PR $pr is labelled needs-lead. The lead clears it first."; continue; }
  [[ "$title" =~ ^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?:\ .+ ]] ||
    { skip "$pr" "PR $pr title is not a conventional commit: $title"; continue; }
  if [ -n "${MERGE_PR_STATE:-}" ] && grep -qx "$head" "$MERGE_PR_STATE/tried"; then
    skip "$pr" "PR $pr was already tested at $head in this run."
    continue
  fi
  checked+=("$pr")
  heads+=("$head")
  titles+=("$title")
  refs+=("pull/$pr/head")
done
[ ${#checked[@]} -gt 0 ] || { echo "Not merged:$failed_prs" >&2; exit 1; }
prs=("${checked[@]}")

git -C "$root" fetch -q origin main "${refs[@]}"
queue=()
cloud_deadline=$((SECONDS + ${CLOUD_PR_WAIT:-480}))
cloud_down=false
read_open
if cloud_outage "${heads[@]}"; then
  cloud_down=true
  echo "WARNING: no ready PR has a cloud run, so GitHub looks down and holds nothing. The full run here decides."
fi
for i in "${!prs[@]}"; do
  pr="${prs[$i]}"
  head="${heads[$i]}"
  git -C "$root" cat-file -e "$head^{commit}" 2>/dev/null || { skip "$pr" "PR $pr head moved while starting. Run again."; continue; }
  fork_point="$(git -C "$root" merge-base origin/main "$head")"
  gates="$(gate_files "$fork_point" "$head")"
  [ -z "$gates" ] || printf 'PR %s changes gate files, so it merges only on a verifier PASS:\n%s\n' "$pr" "$gates"
  weak="$(weakened_tests "$fork_point" "$head")"
  [ -z "$weak" ] || printf 'PR %s changes test counts or budgets, so it merges only on a verifier PASS:\n%s\n' "$pr" "$weak"
  verdict="$(verdict_of "$head")"
  case "$verdict" in
    PASS) ;;
    none) skip "$pr" "PR $pr has no review verdict for $head. A verifier writes $logdir/verdicts/$head.md or verdicts/$head.md in $verify_repo with the line 'Verdict: PASS'."; continue ;;
    *) skip "$pr" "PR $pr review verdict for $head is $verdict. Not merging it."; continue ;;
  esac
  verdicts[i]="$verdict"
  held_below "$i"
  [ -z "$why" ] || { skip "$pr" "PR $pr $why."; continue; }
  changed="$(git -C "$root" diff --no-renames --name-only "$fork_point" "$head")"
  if held_by_github "$pr" "$head" "$cloud_deadline" "$changed"; then continue; fi
  feature="$(feature_of "$pr" | tr '\n' ' ')"
  missing=""
  for name in $feature; do
    ls "$(holdout_dir "$name")/"*.e2e.ts >/dev/null 2>&1 || missing="$name"
  done
  [ -z "$missing" ] || { skip "$pr" "PR $pr names feature $missing, but $(holdout_dir "$missing") has no .e2e.ts holdout tests."; continue; }
  features[i]="$feature"
  reviewed[i]="$(reviewed_features "$head" | tr '\n' ' ')"
  if git -C "$root" merge-tree --write-tree origin/main "$head" >/dev/null 2>&1; then
    queue+=("$i")
  else
    echo "PR $pr does not merge cleanly with main. Rebase it." >&2
    failed_prs="$failed_prs $pr"
    [ -z "${MERGE_PR_STATE:-}" ] || echo "$head" >>"$MERGE_PR_STATE/tried"
  fi
done
[ ${#queue[@]} -gt 0 ] || { echo "Not merged:$failed_prs" >&2; exit 1; }

lock_file() { echo "$verify_dir/locks/merge"; }

write_remote_lock() {
  mkdir -p "$verify_dir/locks" && echo "$(date +%s) $merge_id" >"$(lock_file)" &&
    git -C "$verify_dir" add locks/merge && git -C "$verify_dir" commit -qm "merge lock: $merge_id" >/dev/null || return 1
  git -C "$verify_dir" push -q >/dev/null 2>&1 && return 0
  git -C "$verify_dir" reset -q --hard HEAD~1
  return 1
}

take_remote_lock() {
  local n held
  for n in 1 2 3; do
    git -C "$verify_dir" pull -q --rebase >/dev/null 2>&1 || return 1
    if held="$(cat "$(lock_file)" 2>/dev/null)" && [ "${held#* }" != "$merge_id" ] && [ $(($(date +%s) - ${held%% *})) -lt "$remote_lock_ttl" ]; then
      echo "Waiting for the merge run ${held#* } to release the lock in $verify_repo." >&2
      return 1
    fi
    write_remote_lock && { holding_remote=true; return 0; }
  done
  return 1
}

refresh_remote_lock() {
  $holding_remote || return 0
  local held
  git -C "$verify_dir" pull -q --rebase >/dev/null 2>&1 &&
    { ! held="$(cat "$(lock_file)" 2>/dev/null)" || [ "${held#* }" = "$merge_id" ]; } &&
    write_remote_lock || echo "Could not refresh the merge lock." >&2
}

beat_clone() {
  git clone -q "$verify_dir" "$1" &&
    git -C "$1" remote set-url origin "$(git -C "$verify_dir" remote get-url origin)" &&
    git -C "$1" config user.name "$(git -C "$verify_dir" config user.name)" &&
    git -C "$1" config user.email "$(git -C "$verify_dir" config user.email)"
}
beat_remote_lock() {
  git -C "$1" fetch -q origin main && git -C "$1" reset -q --hard origin/main || return 0
  [ "$(cut -d' ' -f2- "$1/locks/merge" 2>/dev/null)" = "$merge_id" ] || return 1
  echo "$(date +%s) $merge_id" >"$1/locks/merge" && git -C "$1" commit -qam "merge lock: $merge_id" && git -C "$1" push -q origin HEAD:main
  return 0
} >/dev/null 2>&1
start_heartbeat() {
  local hb="$verify_dir.beat-$$"
  beat_clone "$hb" >/dev/null 2>&1 || return 0
  (while sleep "${MERGE_LOCK_BEAT:-60}"; do beat_remote_lock "$hb" || break; done; rm -rf "$hb") &
  heartbeat_pid=$!
}
release_remote_lock() {
  local n
  holding_remote=false
  for n in 1 2 3; do
    git -C "$verify_dir" pull -q --rebase || true
    [ "$(cut -d' ' -f2- "$(lock_file)" 2>/dev/null)" = "$merge_id" ] || return 0
    git -C "$verify_dir" rm -q locks/merge && git -C "$verify_dir" commit -qm "merge unlock: $merge_id" || return 0
    git -C "$verify_dir" push -q && return 0
    git -C "$verify_dir" reset -q --hard HEAD~1
  done
} >/dev/null 2>&1

process_start() { ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//; s/ *$//' || true; }

lock_is_stale() {
  local line pid started
  if ! line="$(cat "$lock/pid" 2>/dev/null)"; then
    local modified
    modified="$(stat -c %Y "$lock" 2>/dev/null || stat -f %m "$lock" 2>/dev/null)" || return 1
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

if ! $dry && [ -d "$verify_dir/.git" ]; then
  waited=0
  until take_remote_lock; do
    [ "$waited" -lt "$remote_lock_ttl" ] || { echo "Another merge run held the lock in $verify_repo for too long. Exiting."; exit 0; }
    sleep 30
    waited=$((waited + 30))
  done
  start_heartbeat
fi

look_at() {
  local now
  why=""
  if ! $2 || [ "$open_list" = unread ] || ! now="$(gh api "repos/{owner}/{repo}/pulls/${prs[$1]}" --jq '"\(if .merged then "merged" else .state end) \(.head.sha) \(.draft) \([.labels[].name] | index("needs-lead") != null)"')" || [ -z "$now" ]; then
    why="cannot be checked, since GitHub cannot be read. Left out until the next round"
    return 0
  fi
  case "$now" in
    "open ${heads[$1]} false false")
      held_below "$1"
      [ "$(verdict_of "${heads[$1]}")" = PASS ] || why="no longer has a PASS at ${heads[$1]}. Left out"
      ;;
    "open ${heads[$1]} true "*) why="became a draft. Left out" ;;
    "open ${heads[$1]} "*) why="got the needs-lead label. Left out" ;;
    "open "*) why="has a new head. Left out" ;;
    "merged "*) why="is already merged. Left out" ;;
    *) why="is no longer open. Left out" ;;
  esac
  [ -z "$why" ] || $dry || [ -z "${MERGE_PR_STATE:-}" ] || : >"$MERGE_PR_STATE/changed"
}

look_again() {
  local i why fetched=true left=()
  git -C "$root" fetch -q origin main || fetched=false
  read_open
  for i in "${queue[@]}"; do
    look_at "$i" "$fetched"
    if [ -n "$why" ]; then
      echo "PR ${prs[$i]} $why."
    else
      left+=("$i")
      [ -z "${MERGE_PR_STATE:-}" ] || echo "${heads[$i]}" >>"$MERGE_PR_STATE/tried"
    fi
  done
  queue=(${left[@]+"${left[@]}"})
}
look_again
if [ ${#queue[@]} -eq 0 ]; then
  echo "Nothing is left to merge."
  [ -z "$failed_prs" ] || { echo "Not merged:$failed_prs" >&2; exit 1; }
  exit 0
fi
git -C "$work" checkout -q --force --detach origin/main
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
    [ ! -d "$main_checkout/${dir}node_modules" ] || copy_tree "$main_checkout/${dir}node_modules" "$work/${dir}node_modules" || return 1
  done
  [ "$(cd "$work/node_modules/@finances/core" && pwd -P)" = "$(cd "$work/packages/core" && pwd -P)" ]
}

install() {
  local lockhash started=$SECONDS
  refresh_remote_lock
  lockhash="$(git -C "$work" hash-object package-lock.json)"
  [ "$lockhash" != "$installed_lock" ] || return 0
  find "$work" -name node_modules -type d -prune -exec rm -rf {} +
  if clone_installs; then
    echo "Cloned node_modules from the main checkout in $((SECONDS - started))s."
  else
    find "$work" -name node_modules -type d -prune -exec rm -rf {} +
    (cd "$work" && npm ci --no-audit --no-fund >/dev/null) || return 1
    echo "npm ci took $((SECONDS - started))s."
  fi
  installed_lock="$lockhash"
}

stop_round() {
  local head
  for head in $pending; do resolve "$head" error "$2. No test failed"; done
  echo "$2, so this round stops. No test failed." >&2
  exit "$1"
}

install_or_stop() { install || stop_round 70 "The install failed"; }

lock_or_stop() {
  $holding_remote || return 0
  git -C "$verify_dir" pull -q --rebase >/dev/null 2>&1 || true
  [ "$(cut -d' ' -f2- "$(lock_file)" 2>/dev/null)" = "$merge_id" ] || stop_round 71 "This run no longer holds the merge lock"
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


unit_specs() {
  perl -ne 's/\e\[[0-9;]*m//g;
    if (/^ FAIL +(\S+\.(?:test|spec)\.tsx?)/) { push @p, $1 }
    elsif (m{^npm error location .*/((?:apps|packages)/[^/\s]+)$}) { print @p ? map("$1 $_\n", @p) : "! $1\n"; @p = () }
    END { print "! $_\n" for @p }' "$1" 2>/dev/null | sort -u
}
check_part() {
  local specs ws f rest
  cd "$work" && npm run check && return 0
  unit_failed "$logbase.check.log" || return 1
  specs="$(unit_specs "$logbase.check.log")"
  [ -n "$specs" ] && ! grep -q '^! ' <<<"$specs" || return 1
  echo "Unit tests failed under load. Running them alone."
  while read -r ws f; do (cd "$ws" && npx vitest run "$f") || return 1; done <<<"$specs"
  for ws in $(cut -d' ' -f1 <<<"$specs" | sort -u); do
    rest="$(cd "$ws" && node -p "require('./package.json').scripts.test.split('&&').slice(1).join('&&')")"
    [ -z "$rest" ] || (cd "$ws" && sh -c "$rest") || return 1
  done
  bash scripts/merge-pr.test.sh && bash scripts/cloud-run.test.sh && npm run build || return 1
  sed 's/^/Passed alone: /' <<<"$specs"
}
took() {
  local name="$1" from=$SECONDS rc=0
  shift
  "$@" || rc=$?
  echo "$name took $((SECONDS - from))s." >>"$logbase.times"
  return "$rc"
}
e2e_part() {
  local s pids=() codes=() rc=0 only=()
  ! $cloud_only_holdouts || only=(e2e/holdout --pass-with-no-tests)
  for s in 1 2; do
    (cd "$work-e2e$([ "$s" = 1 ] || echo 2)/apps/web" && E2E_PORT=$(($1 + s)) took "Playwright shard $s of 2" npx playwright test ${only[@]+"${only[@]}"} --shard="$s/2" --workers="$e2e_workers" --reporter=line --retries=1 --max-failures=5 --trace on-first-retry --output "$logbase.results/$s") >"$logbase.e2e$s.log" 2>&1 &
    pids+=($!)
  done
  for s in "${pids[@]}"; do if wait "$s"; then codes+=(0); else codes+=(1) rc=1; fi; done
  cat "$logbase.e2e1.log" "$logbase.e2e2.log"
  for s in 1 2; do
    [ "${codes[s - 1]}" != 0 ] || grep -q '^Running ' "$logbase.e2e$s.log" || echo "  0 passed" >>"$logbase.e2e$s.log"
  done
  return "$rc"
}

verified_on_main() {
  local head="${heads[$1]}" f short name
  [ "$(verdict_of "$head")" = PASS ] || return 1
  for f in "$verify_dir/verdicts/$head".*.done; do
    [ -f "$f" ] || return 1
    grep -q '^check rc=0' "$f" || return 1
    ! grep -qE '^(check|core_holdout|api_holdout) rc=[1-9]' "$f" || return 1
    short="$(sed -nE 's/^testing [0-9a-f]+ merged with main ([0-9a-f]+)$/\1/p' "$f" | tail -n 1)"
    if [ -n "$short" ]; then
      [[ "$base" == "$short"* ]] || return 1
    else
      git -C "$work" merge-base --is-ancestor "$base" "$head" || return 1
    fi
  done
  for name in ${features[$1]}; do [ -f "$verify_dir/verdicts/$head.$name.done" ] || return 1; done
}
unit_holdout_part() {
  local dir
  for dir in packages/core apps/api; do
    [ ! -d "$work-e2e/$dir/src/holdout" ] || (cd "$work-e2e/$dir" && npx vitest run src/holdout) || return 1
  done
}

importers() {
  local file name="${1##*/}"
  for file in $(cd "$work/apps/web" && grep -lE "from [\"']\./${name%.ts}(\.ts)?[\"']" "${1%/*}"/*.ts 2>/dev/null); do
    case "$file" in *.e2e.ts) printf '%s\n%s\n' "$1" "$file" ;; *) importers "$file" ;; esac
  done
}
failed_files() {
  local found file
  found="$(awk '/^ +[0-9]+ failed/ { on = 1; next } on && (/^ +[0-9]+ / || /^[^ ]/) { on = 0 } on && /›/' "$1" | grep -oE 'e2e/[^ :]+\.ts' | sort -u || true)"
  grep -q '\.e2e\.ts$' <<<"$found" || return 0
  for file in $found; do
    case "$file" in *.e2e.ts) echo "$file" ;; *) importers "$file" ;; esac
  done | sort -u
}

blame_passes() {
  local log="$1" file present=()
  shift
  for file in "$@"; do [ ! -f "$work/apps/web/$file" ] || present+=("$file"); done
  [ ${#present[@]} -gt 0 ] || return 0
  local code=0
  (cd "$work/apps/web" && E2E_PORT=$((20000 + RANDOM % 20000)) npx playwright test --reporter=list --retries=1 "${present[@]}") >"$log" 2>&1 </dev/null || code=$?
  lock_or_stop
  return "$code"
}

rerun_e2e() {
  local log="$1"
  local code=0
  shift
  (cd "$work-e2e/apps/web" && E2E_PORT=$((20000 + RANDOM % 20000)) npx playwright test --reporter=line --retries=1 "$@") >"$log" 2>&1 </dev/null || code=$?
  lock_or_stop
  return "$code"
}

e2e_ids() {
  perl -ne 's/\e\[[0-9;]*[A-Za-z]//g;
    if (/^ +\d+ failed/) { $on = 1; next }
    $on = 0 if /^ +\d+ / || /^\S/;
    next unless $on && m{\be2e/};
    s/^ +//; s/(\s|\xe2\x94\x80)+$//; s/(\.\w+):\d+:\d+/$1/; print "$_\n"' "$@" 2>/dev/null | sort -u || true
}
e2e_named() {
  perl -ne 's/\e\[[0-9;]*[A-Za-z]//g;
    next unless s/^ +\xe2\x9c\x93 +\d+ +//;
    s/( \(retry #\d+\))? \([0-9.]+(ms|s|m|h)\)$//; s/(\.\w+):\d+:\d+/$1/; print' "$1" 2>/dev/null | sort -u || true
}
named_checks() { local ids="$1" name; shift; for name in $(batch_features "$@"); do grep -F "e2e/holdout/$name/" <<<"$ids" || true; done; }
changed_ids() {
  local line file
  while IFS= read -r line; do
    file="$(grep -v 'e2e/holdout/' <<<"$line" | grep -oE 'e2e/[^ :]+\.tsx?' | head -n 1 || true)"
    if [ -n "$file" ] && batch_touches "$base" "$file"; then printf '%s\n' "$line"; fi
  done <<<"$1"
}
unanswered() { comm -23 <(e2e_ids "$logbase.e2e.log") <({ e2e_named "$1"; e2e_ids "$1"; } | sort -u) | grep . || true; }
owed() {
  local line file named
  named="$(e2e_named "$2")"
  while IFS= read -r line; do
    file="$(grep -oE 'e2e/[^ :]+\.tsx?' <<<"$line" | head -n 1 || true)"
    [ -n "$file" ] && [ -f "$work/apps/web/$file" ] || continue
    [ -n "$named" ] && ! git -C "$work" diff --quiet "$1" HEAD -- "apps/web/$file" && continue
    printf '%s\n' "$line"
  done
}
visible_files() { grep -v 'e2e/holdout/' | grep -oE 'e2e/[^:]+\.e2e\.ts' | sort -u || true; }
skipped_some() { perl -ne 's/\e\[[0-9;]*[A-Za-z]//g; $n = 1 if /^ +\d+ did not run/; END { exit !$n }' "$1" 2>/dev/null; }
stopped_early() { grep -q 'Testing stopped early' "$1" 2>/dev/null; }
ran_all() { ! stopped_early "$1" && ! skipped_some "$1" && ! grep -q 'not a part of any test' "$1"; }
finished() {
  perl -ne 's/\e\[[0-9;]*[A-Za-z]//g; $done = 1 if /^ +\d+ (passed|failed|flaky|skipped)/; $cut = 1 if /^ +\d+ interrupted/; $early = 1 if /Testing stopped early/;
    END { exit !($done && ($early || !$cut)) }' "$1" 2>/dev/null
}
shards_finished() { finished "$1.e2e1.log" && finished "$1.e2e2.log"; }

run_e2e_limited() {
  local log="$1" code=0
  shift
  rm -f "$log.timeout"
  set -m
  (cd "$work-e2e/apps/web" && E2E_PORT=$((20000 + RANDOM % 20000)) npx playwright test --reporter=line --retries=1 "$@") >"$log" 2>&1 </dev/null &
  stage_pid=$!
  set +m
  perl -e 'sleep shift; open(my $mark, ">", $ARGV[1]); kill "TERM", -$ARGV[0]' "$stage_limit" "$stage_pid" "$log.timeout" &
  watchdog_pid=$!
  wait "$stage_pid" || code=$?
  { kill -KILL "$watchdog_pid" && wait "$watchdog_pid"; } 2>/dev/null || true
  stage_pid="" watchdog_pid=""
  lock_or_stop
  [ ! -e "$log.timeout" ] && { [ "$code" -eq 0 ] || { finished "$log" && ! stopped_early "$log" && grep -qE '^ +[0-9]+ failed' "$log"; }; }
}

hidden_tree() {
  install || { installed_lock=""; return 1; }
  rm -rf "$work-e2e"
  copy_tree "$work" "$work-e2e" && add_holdouts
}

run_on_main() {
  local batch ok=0
  batch="$(git -C "$work" rev-parse HEAD)"
  git -C "$work" checkout -q --force --detach "$base" || return 1
  hidden_tree && run_e2e_limited "$@" || ok=1
  git -C "$work" checkout -q --force --detach "$batch" || return 1
  return "$ok"
}

raise_once() {
  local open
  ! $dry || return 0
  open="$(gh api --paginate 'repos/{owner}/{repo}/issues?state=open&per_page=100' --jq ".[] | select(.title == \"$1\") | .number" 2>/dev/null)" || open=""
  [ -n "$open" ] || gh api "repos/{owner}/{repo}/issues" -f title="$1" -f body="$2" -f 'labels[]=needs-lead' >/dev/null 2>&1 ||
    echo "Could not raise an issue: $1." >&2
}

raise_visible() {
  local file
  for file in $(grep -v 'e2e/holdout/' <<<"$1" | grep -oE 'e2e/[^ :]+\.tsx?' | sort -u); do
    raise_once "a visible test fails on main: $file" "It fails on main at ${base:0:7}. The merge log names the test."
  done
}

old_failure() {
  printf 'Fails on main too:\n%s\n' "$1"
  ! grep -q 'e2e/holdout/' <<<"$1" || raise_once "a check fails on main" "A check fails on main at ${base:0:7}. The merge log names it."
  raise_visible "$1"
}

check_main() {
  local log="$logbase.main.log" old
  ! $dry || return 0
  echo "Checking whether main fails them too."
  if ! run_on_main "$log" "$@"; then
    echo "Could not run them on main."
    return 0
  fi
  old="$(comm -12 <(e2e_ids "$logbase.e2e.log") <(e2e_ids "$log"))"
  [ -z "$old" ] || old_failure "$old"
}

judge_hidden() {
  local first old named changed certain unnamed fresh=""
  new_failures="" repeated="" main_failed="" main_known=true
  [ ! -e "$logbase.timeout" ] && shards_finished "$logbase" || return 2
  first="$(e2e_ids "$logbase.e2e.log")"
  echo "Running the failed checks again."
  run_e2e_limited "$logbase.rerun.log" --reporter=list "$@" || return 2
  changed="$(changed_ids "$first")"
  repeated="$({ comm -12 <(echo "$first") <(e2e_ids "$logbase.rerun.log"); echo "$changed"; } | grep . | sort -u || true)"
  ! skipped_some "$logbase.rerun.log" || [ "$repeated" = "$first" ] || return 2
  unnamed="$(comm -23 <(echo "$first") <({ echo "$repeated"; e2e_named "$logbase.rerun.log"; } | sort -u) | grep . || true)"
  [ -n "$repeated" ] || { [ -z "$unnamed" ] && ran_all "$logbase.e2e.log" && ran_all "$logbase.rerun.log" || return 2; return 0; }
  named="$(named_checks "$repeated" ${kept[@]+"${kept[@]}"})"
  certain="$(printf '%s\n%s\n' "$named" "$changed" | grep . | sort -u || true)"
  echo "Comparing with main."
  if run_on_main "$logbase.main.log" "$@"; then
    main_failed="$(e2e_ids "$logbase.main.log")"
    old="$(comm -12 <(echo "$repeated") <(echo "$main_failed") | grep . || true)"
    fresh="$(comm -23 <(echo "$repeated") <(echo "$main_failed") | grep . || true)"
    ! skipped_some "$logbase.main.log" || [ -z "$(comm -23 <(echo "$fresh") <(echo "$certain") | grep . || true)" ] || return 2
    [ -z "$old" ] || old_failure "$old"
  else
    main_known=false
    [ -n "$certain" ] || return 2
  fi
  new_failures="$(printf '%s\n%s\n' "$certain" "$fresh" | grep . | sort -u || true)"
  [ -z "$new_failures" ] || return 1
  [ -z "$unnamed" ] && ran_all "$logbase.e2e.log" && ran_all "$logbase.rerun.log" && ! skipped_some "$logbase.main.log" || return 2
}

cannot_judge() {
  local i
  for i in "$@"; do
    failed_prs="$failed_prs ${prs[$i]}"
    resolve "${heads[$i]}" error "${unjudged-Could not compare with main}. No test failed"
    echo "PR ${prs[$i]} was not judged. No test failed it and its PASS stands." >&2
  done
  raise_once "a merge run could not be judged" "A merge run on main at ${base:0:7} could not judge$(for i in "$@"; do printf ' #%s' "${prs[$i]}"; done). The merge log says why."
}

fail_check() {
  local i="$1" ids note="A check failed"
  shift
  failed_prs="$failed_prs ${prs[$i]}"
  ids="$(e2e_ids "$2")"
  if grep -q 'holdout/' <<<"$ids"; then
    note="$(hidden_note "${prs[$i]}" "$ids")"
    note="A${note#a}"
  fi
  resolve "${heads[$i]}" failure "$note"
  echo "PR ${prs[$i]} fails a check. Not merging it." >&2
  report_fail "${prs[$i]}" "${heads[$i]}" "$@"
}

blame_hidden() {
  local i file log run mine ids owners=() rest=() files="$blame_files" outer="${carried-}"
  carried="$outer $(run_features "$@")"
  for i in "$@"; do
    stack "$i"
    [ ${#kept[@]} -gt 0 ] || continue
    log="$logmain-blame-${prs[$i]}.log"
    if ! hidden_tree; then
      cannot_judge "$i"
      continue
    fi
    run=()
    for file in $files; do [ ! -e "$work-e2e/apps/web/$file" ] || run+=("$file"); done
    mine="$({ named_checks "$repeated" "$i"; changed_ids "$repeated"; ! $main_known || comm -23 <(echo "$repeated") <(echo "$main_failed"); } | grep . | sort -u || true)"
    if ! run_e2e_limited "$log" "${run[@]}"; then
      if [ -n "$(named_checks "$repeated" "$i")" ]; then cannot_judge "$i"; else rest+=("$i"); fi
      continue
    fi
    ids="$(e2e_ids "$log")"
    if [ -n "$(comm -12 <(echo "$mine") <(echo "$ids") | grep . || true)" ]; then
      fail_check "$i" "Alone it fails a check." "$log"
    elif skipped_some "$log" || { ! $main_known && [ -n "$(comm -12 <(echo "$repeated") <(echo "$ids") | grep . || true)" ]; }; then
      cannot_judge "$i"
    else
      rest+=("$i")
    fi
  done
  carried="$outer"
  [ ${#rest[@]} -gt 0 ] || return 0
  if [ ${#rest[@]} -eq $# ]; then
    echo "No PR fails it alone."
    for i in "${rest[@]}"; do [ -z "${features[$i]// /}" ] || owners+=("$i"); done
    for i in "${rest[@]}"; do [ -n "${features[$i]// /}" ] || owners+=("$i"); done
    split_batch "${owners[@]}"
    return 0
  fi
  land "${rest[@]}"
}

unit_failed() { perl -ne '$f = 1 if /Test(s| Files)\s+\d+ failed/; END { exit !$f }' "$@" 2>/dev/null; }

flaky_lines() {
  echo "Flaky, fix these:"
  perl -pe 's/\e\[[0-9;]*m//g' "$@" 2>/dev/null | grep -E '^ +[0-9]+\) \[|^ FAIL ' | sort -u || true
}

batch_touches() {
  local names f
  names="$(git -C "$work" diff --name-only "$1" HEAD)" || return 0
  shift
  for f in "$@"; do grep -F "$(basename "$f")" >/dev/null <<<"$names" && return 0; done
  return 1
}

unit_dirs() { flaky_lines "$@" | grep -oE '[A-Za-z0-9_./-]+\.(test|spec)\.tsx?' | sed -E 's|[^/]*$||' | grep . | sort -u || true; }

pr_files() { git -C "$work" diff --no-renames --name-only "$base...${heads[$1]}" 2>/dev/null || true; }

suspects() {
  local dirs i d names
  dirs="$(unit_dirs "$logbase.check.log" "$logbase.holdout.log")"
  [ -n "$dirs" ] || return 0
  for i in "$@"; do
    names="$(pr_files "$i")"
    for d in $dirs; do
      if sed "s|^|/|" <<<"$names" | grep -qF "/$d"; then echo "$i"; break; fi
    done
  done
}

flaky_batch() {
  $retry_flaky || return 1
  local failed files log="$logbase"
  [ -f "$log.failed" ] || return 1
  failed="$(tr '\n' ' ' <"$log.failed")"
  if [ "$failed" = "e2e " ] && ran_all "$log.e2e.log" && shards_finished "$log"; then
    ! e2e_ids "$log.e2e.log" | grep 'e2e/holdout/' >/dev/null || return 1
    files="$(failed_files "$log.e2e.log" | tr '\n' ' ')"
    [ -n "$files" ] || return 1
    # shellcheck disable=SC2086
    ! batch_touches "$base" $files || return 1
    echo "Batch failed in ${files% }. Running those files again on the same batch."
    # shellcheck disable=SC2086
    rerun_e2e "$log.rerun.log" --reporter=list $files || { tail -n 25 "$log.rerun.log" >&2; return 1; }
    [ -z "$(unanswered "$log.rerun.log")" ] || return 1
    flaky_list "$log.e2e.log"
    return 0
  fi
  [ -n "$failed" ] || return 1
  unit_failed "$log.check.log" "$log.holdout.log" || return 1
  [ -z "$(suspects "$@")" ] || return 1
  files="$(flaky_lines "$log.check.log" "$log.holdout.log" | grep -oE '[A-Za-z0-9_./-]+\.(test|spec)\.tsx?' | sort -u | tr '\n' ' ')"
  [ -n "$files" ] || return 1
  # shellcheck disable=SC2086
  ! batch_touches "$base" $files || return 1
  echo "Batch failed in unit tests. Running the batch once more."
  stage || return 1
  flaky_list "$log.check.log" "$log.holdout.log"
  return 0
}

script_tests() {
  local file
  for file in "$work"/scripts/*.test.sh; do (cd "$work" && bash "$file") || return 1; done
}

# True when the check failed in the script tests and they fail on main too, so no PR is to blame.
lane_fault() {
  local batch_head code=0
  grep -qx check "$logbase.failed" 2>/dev/null || return 1
  ! unit_failed "$logbase.check.log" && grep -q '^FAIL ' "$logbase.check.log" || return 1
  batch_head="$(git -C "$work" rev-parse HEAD)"
  git -C "$work" checkout -q --force --detach "$base" || return 1
  script_tests >"$logbase.scripts-on-main.log" 2>&1 </dev/null || code=1
  git -C "$work" checkout -q --force --detach "$batch_head"
  [ "$code" -eq 1 ]
}

flaky_list() { flaky_lines "$@" | grep -v 'holdout/' || true; }

fail_alone() {
  local i="$1"
  blamed=true
  failed_prs="$failed_prs ${prs[$i]}"
  resolve "${heads[$i]}" failure "Fails ${files% }"
  echo "PR ${prs[$i]} fails ${files% }. Not merging it. Log: $logmain-blame-${prs[$i]}.log" >&2
  report_fail "${prs[$i]}" "${heads[$i]}" "Alone it fails ${files% }, which pass on main." "$logmain-blame-${prs[$i]}.log"
}

among() { grep -F "$(printf '%s \n' "$@")" || true; }

fails_them_too() {
  local log="$1" shared="$2"
  shift 2
  ran_all "$log" && finished "$log" && [ -z "$(unanswered "$log" | among "$@")" ] &&
    [ -z "$(comm -23 <(echo "$shared") <(e2e_ids "$log"))" ]
}

split_batch() {
  local half=$(($# / 2)) retry_flaky=false
  echo "Splitting the batch in half."
  land "${@:1:half}"
  land "${@:$((half + 1))}"
}

part() {
  local name="$1"
  shift
  (took "$name" "$@") >"$logbase.$name.log" 2>&1 </dev/null && { : >"$logbase.$name.done"; return; }
  : >"$logbase.$name.done"
  echo "$name" >>"$logbase.failed"
  [ "$name" = e2e ] || kill -TERM 0
}

run_stage() {
  set +m
  $e2e_only || $cloud_only_holdouts || part check check_part &
  part e2e e2e_part $((20000 + RANDOM % 20000)) &
  $e2e_only || part holdout unit_holdout_part &
  wait
}

shift_years() {
  local years="$verify_dir/demo-year.sh"
  [ -r "$years" ] && bash -n "$years" && . "$years" && use_demo_year "$work" "$@" || stop_round 70 "Could not set the demo year in the hidden checks"
}

place_unit() {
  local from
  from="$(holdout_dir "$1")/$2"
  [ -d "$from" ] || return 0
  mkdir -p "$work-e2e/$3/src/holdout"
  cp "$from/"* "$work-e2e/$3/src/holdout/"
  shift_years "$work-e2e/$3/src/holdout"
}

batch_features() { local i; for i in "$@"; do echo "${features[$i]-}"; done; }
run_features() { local i; for i in "$@"; do echo "${features[$i]-} ${reviewed[$i]-}"; done; }
reviewed_only() {
  local i name own
  own=" $(batch_features "$@" | tr '\n' ' ') "
  for i in "$@"; do
    for name in ${reviewed[$i]-}; do case "$own" in *" $name "*) ;; *) return 0 ;; esac; done
  done
  return 1
}
hidden_features() { { run_features ${kept[@]+"${kept[@]}"}; echo "${carried-}"; } | tr ' ' '\n' | grep . | sort -u || true; }

lists() { (cd "$1/apps/web" && npx playwright test "$2" --list --pass-with-no-tests) >/dev/null 2>&1 </dev/null; }

fails_on_main() {
  local batch broken=1 dir="$work-main/apps/web/e2e/holdout/${1%/*}"
  batch="$(git -C "$work" rev-parse HEAD)"
  git -C "$work" checkout -q --force --detach "$base" || return 1
  rm -rf "$work-main"
  if { install || { installed_lock=""; false; }; } && copy_tree "$work" "$work-main" && mkdir -p "$dir" && cp "$work-e2e/apps/web/e2e/holdout/${1%/*}/"*.ts "$dir/"; then
    lists "$work-main" "e2e/holdout/$1" || broken=0
  fi
  git -C "$work" checkout -q --force --detach "$batch" || stop_round 70 "The batch could not be checked out again"
  install_or_stop
  return "$broken"
}

leave_out_unloadable() {
  local file name own
  [ -d "$work-e2e/apps/web/e2e/holdout" ] && ! lists "$work-e2e" e2e/holdout || return 0
  own=" $(batch_features ${kept[@]+"${kept[@]}"} | tr '\n' ' ') "
  for file in $(cd "$work-e2e/apps/web/e2e/holdout" && ls */*.e2e.ts); do
    name="${file%/*}"
    case "$own" in *" $name "*) continue ;; esac
    ! lists "$work-e2e" "e2e/holdout/$file" && fails_on_main "$file" || continue
    rm "$work-e2e/apps/web/e2e/holdout/$file"
    unloadable="${unloadable-} $name"
    echo "Left out, cannot load on main: e2e/holdout/$file"
    raise_once "a hidden check cannot load on main" "A hidden check cannot load on main at ${base:0:7}. The merge log names it."
  done
}

waits_for_load() {
  local name
  for name in ${reviewed[$1]-}; do
    case " ${unloadable-} " in *" $name "*) return 0 ;; esac
  done
  return 1
}

check_loads() {
  unloadable=""
  reviewed_only "$@" || return 0
  hidden_tree >"$logmain-loads.log" || return 0
  grep '^Left out' "$logmain-loads.log" || true
}

add_holdouts() {
  local name own
  own=" $(batch_features ${kept[@]+"${kept[@]}"} | tr '\n' ' ') "
  for name in $(hidden_features); do
    mkdir -p "$work-e2e/apps/web/e2e/holdout/$name"
    cp "$(holdout_dir "$name")/"*.ts "$work-e2e/apps/web/e2e/holdout/$name/"
    shift_years "$work-e2e/apps/web/e2e/holdout/$name"
    case "$own" in *" $name "*)
      place_unit "$name" core packages/core
      place_unit "$name" api apps/api ;;
    esac
    echo "Running holdout tests for $name."
  done
  leave_out_unloadable
}

load_now() { uptime | sed -E 's/.*load averages?: *([0-9]+).*/\1/'; }

wait_for_load() {
  local limit waited=0
  limit=$(($(getconf _NPROCESSORS_ONLN) * 2))
  while [ "$(load_now)" -ge "$limit" ] && [ "$waited" -lt "$load_wait_limit" ]; do
    [ "$waited" -gt 0 ] || echo "Load is $(load_now), at or over $limit. Waiting up to ${load_wait_limit}s so tests do not flake."
    sleep 30
    waited=$((waited + 30))
  done
}

test_batch() {
  attempt=$((attempt + 1))
  logbase="$logmain-try$attempt"
  [ "$attempt" -gt 1 ] || wait_for_load
  install_or_stop
  lock_or_stop
  rm -rf "$work-e2e"
  copy_tree "$work" "$work-e2e"
  add_holdouts
  rm -rf "$work-e2e2"
  copy_tree "$work-e2e" "$work-e2e2"
  local started=$SECONDS code=0 load
  load="$(load_now)"
  set -m
  run_stage &
  stage_pid=$!
  set +m
  perl -e 'sleep shift; open(my $mark, ">", $ARGV[1]); kill "TERM", -$ARGV[0]' "$stage_limit" "$stage_pid" "$logbase.timeout" &
  watchdog_pid=$!
  wait "$stage_pid" || code=$?
  { kill -KILL "$watchdog_pid" && wait "$watchdog_pid"; } 2>/dev/null || true
  stage_pid=""
  watchdog_pid=""
  stage_took=$((SECONDS - started))
  echo "Check and Playwright took ${stage_took}s."
  echo "$(getconf _NPROCESSORS_ONLN) cores. Load $load at the start and $(load_now) at the end."
  cat "$logbase.times" 2>/dev/null || true
  lock_or_stop
  awk '/^ +[0-9]+ flaky/ { on = 1; print "Flaky, fix these:"; next } on && (/^ +[0-9]+ / || /^[^ ]/) { on = 0 } on && /›/' "$logbase.e2e.log" 2>/dev/null | grep -v 'holdout/' || true
  sed -n 's/^Passed alone: /Flaky under load, fix: /p' "$logbase.check.log" 2>/dev/null | grep -v 'holdout/' || true
  if [ -f "$logbase.failed" ]; then
    echo "Failed: $(tr "\n" " " <"$logbase.failed")" >&2
  elif [ "$code" -ne 0 ]; then
    echo "Stage was killed or timed out after ${stage_limit}s." >&2
  else
    return 0
  fi
  local name
  for name in check e2e holdout; do
    [ -f "$logbase.$name.log" ] || continue
    [ ! -s "$logbase.failed" ] || grep -qx "$name" "$logbase.failed" || continue
    echo "--- $name (last lines) ---" >&2
    tail -n 25 "$logbase.$name.log" >&2
  done
  echo "Playwright traces: $logbase.results" >&2
  return 1
}

shadow_push() {
  shadow_branch=""
  [ -n "${MERGE_SHADOW:-}" ] && ! $dry || return 0
  local branch sha
  sha="$(git -C "$work" rev-parse HEAD)"
  [ "$sha" != "$shadowed_sha" ] || return 0
  shadowed_sha="$sha"
  install >/dev/null 2>&1 || return 0
  branch="shadow/$(date -u +%Y%m%d-%H%M%S)-$RANDOM"
  timeout 180 git -C "$work" push -q origin "HEAD:refs/heads/$branch" >/dev/null 2>&1 || { echo "Shadow: could not push $branch."; return 0; }
  shadow_branch="$branch"
}

shadow_record() {
  [ -n "$shadow_branch" ] || return 0
  local file="shadow/${shadow_branch#shadow/}.txt" i
  {
    mkdir -p "$verify_dir/shadow"
    {
      echo "branch: $shadow_branch"
      echo "sha: $(git -C "$work" rev-parse HEAD)"
      echo "base: $base"
      echo "prs: $(for i in "${kept[@]}"; do printf '%s ' "${prs[$i]}"; done | sed 's/ $//')"
      echo "lane: $([ "$1" -eq 0 ] && echo pass || echo fail)"
      echo "failed: $({ [ "$1" -eq 0 ] || tr '\n' ' ' <"$logbase.failed"; } 2>/dev/null | sed 's/ $//' | grep . || echo none)"
      echo "seconds: $2"
      echo "decided: $3"
      echo "cloud: $4"
      [ -z "${5:-}" ] || echo "audit: $5"
    } >"$verify_dir/$file"
    git -C "$verify_dir" add "$file" && git -C "$verify_dir" commit -qm "shadow: $shadow_branch" &&
      git -C "$verify_dir" pull -q --rebase && git -C "$verify_dir" push -q
  } >/dev/null 2>&1 || true
}

audits_without_evidence() {
  { cat "$verify_dir"/shadow/*.txt 2>/dev/null || true; } | awk '/^audit: no evidence/ { n++; next } /^audit: / { n = 0 } END { print n + 0 }'
}

audit_evidence() {
  local judged=true
  if [ "$1" -ne 0 ]; then
    if ran_out || { [ ! -s "$logbase.failed" ] && [ ! -f "$logbase.timeout" ]; }; then judged=false; fi
  fi
  case "$judged:$1:$2" in
    true:0:pass | true:[1-9]*:red*) echo agrees ;;
    true:0:red*) echo disagrees ;;
    true:[1-9]*:pass) only_hidden_failed && echo agrees || echo disagrees ;;
    *) if [ "$3" = paused ]; then echo "no evidence (paused)"; else echo "no evidence ($(($(audits_without_evidence) + 1)) of 2)"; fi ;;
  esac
}

cloud_mode() {
  local n
  [ -n "$shadow_branch" ] || { echo local; return; }
  [ ! -f "$verify_dir/shadow/off" ] || { echo local; return; }
  git -C "$work" diff --no-renames --name-only "$base" HEAD | cloud_safe_files || { echo local; return; }
  case "$(audits_without_evidence)" in 0) ;; 1) echo audit; return ;; *) echo paused; return ;; esac
  n="$(grep -lE '^decided: (cloud|audit)$' "$verify_dir"/shadow/*.txt 2>/dev/null | wc -l)"
  if audit_due "$((n))"; then echo audit; else echo cloud; fi
}

cloud_off() {
  echo "GitHub and the lane disagree: $1. GitHub decides nothing until shadow/off is removed." >&2
  { echo "$1" >"$verify_dir/shadow/off" && git -C "$verify_dir" add shadow/off && git -C "$verify_dir" commit -qm "cloud merge runs off: $1" &&
    git -C "$verify_dir" pull -q --rebase && git -C "$verify_dir" push -q; } >/dev/null 2>&1 || echo "Could not push shadow/off." >&2
}

only_hidden_failed() {
  case "$(tr '\n' ' ' <"$logbase.failed" 2>/dev/null)" in
    "holdout ") return 0 ;;
    "e2e ") failed_files "$logbase.e2e.log" | grep -q . && ! failed_files "$logbase.e2e.log" | grep -qv '^e2e/holdout/' ;;
    *) return 1 ;;
  esac
}

has_holdouts() { local i c="${carried-}"; [ -z "${c//[[:space:]]/}" ] || return 0; for i in "${kept[@]}"; do [ -z "${features[$i]// /}${reviewed[$i]-}" ] || return 0; done; return 1; }

cloud_stage() {
  local code=0 flaky
  cloud_result=""
  if has_holdouts; then
    cloud_only_holdouts=true
    test_batch || code=$?
    cloud_only_holdouts=false
    [ "$code" -eq 0 ] || { echo "The hidden checks failed. Running everything here."; return 1; }
  fi
  cloud_result="$(cloud_settled "$(git -C "$work" rev-parse HEAD)" push "$1")"
  [ "$cloud_result" = pass ] || { echo "GitHub's run is not a pass ($cloud_result). Running everything here."; return 1; }
  flaky="$(cloud_flaky_tests "$(git -C "$work" rev-parse HEAD)" push)" || echo "Could not read which tests were flaky on GitHub."
  [ -z "$flaky" ] || printf 'Flaky, fix these:\n%s\n' "$flaky"
  echo "GitHub passed check and Playwright on this exact commit."
}

checks_finished() { ${e2e_only-false} || { [ -e "${logbase-}.check.done" ] && [ -e "${logbase-}.holdout.done" ]; }; }

stage() {
  local code=0 started=$SECONDS mode result full_log audit="" by=local
  unfinished=false
  shadow_push || true
  mode="$(cloud_mode)"
  if [ "$mode" = cloud ]; then
    if cloud_stage $((started + ${CLOUD_BATCH_WAIT:-900})); then
      shadow_record 0 $((SECONDS - started)) cloud pass || true
      return 0
    fi
  fi
  if [ "$mode" = audit ]; then stage_limit="$audit_limit" test_batch || code=$?; else test_batch || code=$?; fi
  checks_finished || unfinished=true
  result=none full_log="$logbase"
  [ -z "$shadow_branch" ] || result="$(cloud_settled "$(git -C "$work" rev-parse HEAD)" push "$SECONDS")"
  case "$mode" in
    audit | paused) audit="$(audit_evidence "$code" "$result" "$mode")"; by=audit; echo "Audit of GitHub's run: $audit." ;;
    cloud) case "$code:$result" in 0:red*) echo "DISAGREEMENT: GitHub says $result and the full run here passes. The run here decides." ;; esac ;;
  esac
  case "$mode:$code:$result" in audit:[1-9]*:pass | cloud:[1-9]*:pass)
    if ran_out && echo "The full run here ran out of time and no test failed. GitHub passed this commit." && cloud_stage "$SECONDS"; then
      shadow_record 0 $((SECONDS - started)) cloud pass "$audit" || true
      unfinished=false
      return 0
    fi
    [ -s "$logbase.failed" ] || logbase="$full_log" ;;
  esac
  shadow_record "$code" $((SECONDS - started)) "$by" "$result" "$audit" || true
  [ "$audit" != disagrees ] || cloud_off "$shadow_branch $([ "$code" -eq 0 ] && echo passes || echo fails) here and GitHub says $result"
  if [ "$mode:$code" = audit:0 ] && [ "$result" != pass ] && [ "$stage_took" -gt "$stage_limit" ]; then
    echo "The audit passed after the ${stage_limit}s limit and GitHub has no pass, so nothing merges on it."
    : >"$logbase.timeout"
    code=1
  fi
  return "$code"
}

forget_tried() {
  [ -n "${MERGE_PR_STATE:-}" ] || return 0
  grep -vx "$1" "$MERGE_PR_STATE/tried" >"$MERGE_PR_STATE/tried.left" || true
  mv "$MERGE_PR_STATE/tried.left" "$MERGE_PR_STATE/tried"
}

merge_kept() {
  local i tries why synced left first=true
  if ${unfinished-false}; then
    for i in "$@"; do
      failed_prs="$failed_prs ${prs[$i]}"
      resolve "${heads[$i]}" error "The check did not finish"
      echo "PR ${prs[$i]} is not merged: the check did not finish."
    done
    return 0
  fi
  while [ $# -gt 0 ]; do
    synced=true left=()
    ! $holding_remote || git -C "$verify_dir" pull -q --rebase >/dev/null 2>&1 || synced=false
    ! $synced || lock_or_stop
    read_open
    for i in "$@"; do
      look_at "$i" "$synced"
      if [ -z "$why" ]; then
        left+=("$i")
        continue
      fi
      echo "PR ${prs[$i]} $why."
      case "$why" in
        "is already merged"*) resolve "${heads[$i]}" success "Check and Playwright passed. The PR is already merged" ;;
        *) resolve "${heads[$i]}" error "Left out of this merge run. No test failed" ;;
      esac
      forget_tried "${heads[$i]}"
    done
    if [ ${#left[@]} -lt $# ]; then
      [ ${#left[@]} -eq 0 ] || echo "Testing the rest again without it."
      land ${left[@]+"${left[@]}"}
      return 0
    fi
    if $first; then
      first=false
      git -C "$root" fetch -q origin main
      if [ "$(git -C "$root" rev-parse origin/main)" != "$base" ]; then
        git -C "$work" -c user.name=local-ci -c user.email=local-ci@localhost merge -q --no-edit origin/main >/dev/null 2>&1 ||
          { git -C "$work" merge --abort; echo "main moved and no longer merges cleanly with the batch. Testing again." >&2; return 1; }
        echo "main moved during the run and still merges cleanly. Merging."
      fi
    fi
    i="$1"
    shift
    status "${heads[$i]}" success "Check and Playwright passed on the merge with main"
    resolve "${heads[$i]}" merged
    tries=0
    until gh api -X PUT "repos/{owner}/{repo}/pulls/${prs[$i]}/merge" -f merge_method=squash -f sha="${heads[$i]}" -f commit_title="${titles[$i]} (#${prs[$i]})" >/dev/null; do
      tries=$((tries + 1))
      [ "$tries" -lt 3 ] || { echo "GitHub would not merge PR ${prs[$i]}." >&2; failed_prs="$failed_prs ${prs[$i]}"; break; }
      sleep 5
    done
    [ "$tries" -ge 3 ] || carried="${carried-} $(run_features "$i")"
    [ "$tries" -ge 3 ] || [ -z "${MERGE_PR_STATE:-}" ] || echo "${heads[$i]}" >>"$MERGE_PR_STATE/merged"
  done
}

land() {
  [ $# -gt 0 ] || return 0
  stack "$@"
  [ ${#kept[@]} -gt 0 ] || return 0
  local list=("${kept[@]}") names i
  names="$(for i in "${list[@]}"; do printf '#%s ' "${prs[$i]}"; done)"
  check_loads "${list[@]}"
  local held=() free=()
  for i in "${list[@]}"; do if waits_for_load "$i"; then held+=("$i"); else free+=("$i"); fi; done
  if [ ${#held[@]} -gt 0 ]; then
    unjudged="A hidden check cannot load on main" cannot_judge "${held[@]}"
    [ ${#free[@]} -eq 0 ] || land "${free[@]}"
    return 0
  fi
  echo "Testing ${names% } on main."
  e2e_only=false
  if [ ${#list[@]} -eq 1 ] && verified_on_main "${list[0]}"; then
    e2e_only=true
    echo "The verifier passed check and unit holdouts on this main. Running Playwright only."
  fi
  if stage || flaky_batch "${list[@]}"; then
    if $dry; then
      for i in "${list[@]}"; do resolve "${heads[$i]}" merged; done
      echo "Dry run passed. Would merge ${names% }."
      return 0
    fi
    merge_kept "${list[@]}" || land "${list[@]}"
    return 0
  fi
  if lane_fault; then
    for i in "${list[@]}"; do resolve "${heads[$i]}" error "The merge scripts fail on main too. Not about this PR."; done
    echo "The merge scripts fail their own tests on main too, so no PR is to blame:" >&2
    grep '^FAIL ' "$logbase.scripts-on-main.log" >&2 || true
    [ "${later:-0}" -gt 0 ] || exit 70
    for i in "${list[@]}"; do failed_prs="$failed_prs ${prs[$i]}"; done
    echo "A later batch may hold the fix. Trying it." >&2
    return 0
  fi
  local files="" ids=""
  if [ "$(cat "$logbase.failed" 2>/dev/null)" = e2e ]; then
    ids="$(e2e_ids "$logbase.e2e.log")"
    grep -q "stopped early" "$logbase.e2e.log" || ! shards_finished "$logbase" || files="$(failed_files "$logbase.e2e.log" | tr '\n' ' ')"
  fi
  if grep -q 'e2e/holdout/' <<<"$ids"; then
    local judged=0 blame_files
    blame_files="e2e/holdout $(visible_files <<<"$ids" | tr '\n' ' ')"
    ! grep -v -e 'e2e/holdout/' -e '\.e2e\.ts ' <<<"$ids" | grep . >/dev/null || blame_files=e2e
    # shellcheck disable=SC2086
    judge_hidden $blame_files || judged=$?
    case "$judged" in
      2) cannot_judge "${list[@]}" ;;
      1) if [ ${#list[@]} -eq 1 ]; then
          fail_check "${list[0]}" "It fails a check." "$logbase.e2e.log"
        else
          blame_hidden "${list[@]}"
        fi ;;
      *) if $dry; then
          for i in "${list[@]}"; do resolve "${heads[$i]}" merged; done
          echo "Dry run passed. Would merge ${names% }."
        else
          merge_kept "${list[@]}" || land "${list[@]}"
        fi ;;
    esac
    return 0
  fi
  if [ -z "$ids" ] && [ "$(cat "$logbase.failed" 2>/dev/null)" = e2e ] && reviewed_only "${list[@]}" && ! ran_out && ! run_on_main "$logbase.main.log" e2e/holdout; then
    cannot_judge "${list[@]}"
    return 0
  fi
  [ ${#list[@]} -eq 1 ] || [ -z "$files" ] || ran_all "$logbase.e2e.log" || files=""
  # shellcheck disable=SC2086
  if [ ${#list[@]} -eq 1 ] && [ -n "$files" ] && ! batch_touches "$base" $files; then
    [ -s "$logbase.rerun.log" ] || rerun_e2e "$logbase.rerun.log" --reporter=list $files || true
    if ! ran_all "$logbase.e2e.log" || ! ran_all "$logbase.rerun.log" || [ -n "$(unanswered "$logbase.rerun.log")" ]; then
      unjudged="A test got no result" cannot_judge "${list[@]}"
      return 0
    fi
    echo "PR ${prs[${list[0]}]} fails only in ${files% }, which it does not change. Treating them as flaky."
    flaky_list "$logbase.e2e.log"
    # shellcheck disable=SC2086
    check_main $files
    if $dry; then
      resolve "${heads[${list[0]}]}" merged
      echo "Dry run passed. Would merge ${names% }."
      return 0
    fi
    merge_kept "${list[@]}"
    return 0
  fi
  if [ ${#list[@]} -eq 1 ]; then
    failed_prs="$failed_prs ${prs[${list[0]}]}"
    if ran_out; then
      resolve "${heads[${list[0]}]}" error "The merge run ran out of time. No test failed."
      echo "PR ${prs[${list[0]}]} ran out of time and no test failed. Its PASS stands." >&2
      out_of_time "${prs[${list[0]}]}" "${heads[${list[0]}]}"
      return 0
    fi
    resolve "${heads[${list[0]}]}" failure "Local CI did not pass"
    echo "PR ${prs[${list[0]}]} fails local CI. Not merging it." >&2
    report_fail "${prs[${list[0]}]}" "${heads[${list[0]}]}" "It fails local CI alone." "$logbase.e2e.log" "$logbase.check.log" "$logbase.holdout.log"
    return 0
  fi
  if ran_out; then
    echo "${names% } ran out of time together and no test failed. Not splitting them. Their PASS stands." >&2
    for i in "${list[@]}"; do
      failed_prs="$failed_prs ${prs[$i]}"
      resolve "${heads[$i]}" error "The merge run ran out of time. No test failed."
    done
    return 0
  fi
  local sus=() others=() n
  [ -n "$files" ] || while read -r n; do sus+=("$n"); done < <(suspects "${list[@]}")
  if [ ${#sus[@]} -gt 0 ] && [ ${#sus[@]} -lt ${#list[@]} ]; then
    for i in "${list[@]}"; do case " ${sus[*]} " in *" $i "*) ;; *) others+=("$i") ;; esac; done
    echo "Batch failed in unit tests. Landing the PRs that do not touch their folders first."
    local retry_flaky=false
    land "${others[@]}"
    land "${sus[@]}"
    return 0
  fi
  if [ -z "$files" ]; then
    echo "Batch failed."
    split_batch "${list[@]}"
    return 0
  fi
  echo "Batch failed only in ${files% }. Running those files against each PR alone."
  local rest=() blamed=false quiet=() fell=() batch file free="" mine log shared="" agreed=0 skipped=false
  batch="$(git -C "$work" rev-parse HEAD)"
  for file in $files; do batch_touches "$base" "$file" || free="$free $file"; done
  # shellcheck disable=SC2086
  [ -z "$free" ] || shared="$(e2e_ids "$logbase.e2e.log" | among $free)"
  for i in "${list[@]}"; do
    stack "$i"
    mine="$free"
    for file in $files; do
      case " $free " in *" $file "*) ;; *) if batch_touches "$base" "$file"; then mine="$mine $file"; else skipped=true; fi ;; esac
    done
    if [ -z "${mine// /}" ]; then
      rest+=("$i")
      continue
    fi
    install_or_stop
    log="$logmain-blame-${prs[$i]}.log"
    # shellcheck disable=SC2086
    if blame_passes "$log" $mine; then
      if [ -n "$(unanswered "$log" | among $mine | owed "$batch" "$log")" ]; then quiet+=("$i"); else rest+=("$i"); fi
    elif [ -n "$free" ] && fails_them_too "$log" "$shared" $mine; then
      agreed=$((agreed + 1))
      if [ -z "$(comm -23 <(e2e_ids "$log") <(echo "$shared"))" ]; then fell+=("$i"); else fail_alone "$i"; fi
    else
      fail_alone "$i"
    fi
  done
  if [ ${#fell[@]} -gt 0 ] && [ "$agreed" -eq ${#list[@]} ]; then
    echo "Every PR of the batch fails${free} alone. Treating it as flaky."
    echo "Flaky, fix these:"
    flaky_list "$logbase.e2e.log" | grep -F "$(printf '%s:\n' $free)" || true
    # shellcheck disable=SC2086
    check_main $free
    rest=("${fell[@]}")
  else
    for i in ${fell[@]+"${fell[@]}"}; do fail_alone "$i"; done
  fi
  # shellcheck disable=SC2086
  if ! $blamed && batch_touches "$base" $files; then
    echo "No PR fails those files alone, but the batch changes them."
    split_batch "${list[@]}"
    return 0
  fi
  [ ${#quiet[@]} -eq 0 ] || unjudged="A test got no result" cannot_judge "${quiet[@]}"
  if ! $blamed && [ ${#quiet[@]} -eq 0 ] && [ ${#fell[@]} -eq 0 ]; then
    echo "No PR fails those files alone. Treating them as flaky and merging the batch."
    flaky_list "$logbase.e2e.log"
    rest=("${list[@]}")
  fi
  [ ${#rest[@]} -gt 0 ] || return 0
  if $skipped && [ ${#rest[@]} -lt ${#list[@]} ]; then
    echo "Testing the rest again, since not every failing file ran on each."
    land "${rest[@]}"
    return 0
  fi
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

land_fast_first() {
  local i fast=() rest=()
  base="$(git -C "$root" rev-parse origin/main)"
  for i in "$@"; do if pr_files "$i" | cloud_safe_files; then fast+=("$i"); else rest+=("$i"); fi; done
  later=${#rest[@]}
  land ${fast[@]+"${fast[@]}"}
  later=0
  land ${rest[@]+"${rest[@]}"}
}

land_fast_first "${queue[@]}"
[ -z "$failed_prs" ] || { echo "Not merged:$failed_prs" >&2; exit 1; }
