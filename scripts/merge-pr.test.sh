#!/usr/bin/env bash
# shellcheck disable=SC2034
set -o pipefail
# The merge lane runs these tests inside a merge. Its own settings must not reach them.
for name in $(compgen -e | grep -E '^(MERGE_|VERIFY_DIR$)'); do unset "$name"; done
here="$(cd "$(dirname "$0")" && pwd)"
eval "$(sed -n '/^land()/,/^}/p; /^split_batch()/,/^}/p; /^script_tests()/,/^}/p; /^lane_fault()/,/^}/p; /^flaky_batch()/,/^}/p; /^finished()/,/^}/p; /^shards_finished()/p; /^e2e_named()/,/^}/p; /^skipped_some()/p; /^stopped_early()/p; /^ran_all()/p; /^unanswered()/p; /^owed()/,/^}/p; /^e2e_ids()/,/^}/p; /^flaky_lines()/,/^}/p; /^batch_features()/p; /^reviewed_only()/,/^}/p; /^flaky_list()/p; /^fail_alone()/,/^}/p; /^among()/p; /^fails_them_too()/,/^}/p; /^unit_failed()/p; /^unit_dirs()/p; /^suspects()/,/^}/p; /^land_fast_first()/,/^}/p' "$here/merge-pr.sh")"
eval "$(sed -n '/^is_gate_file()/,/^}/p' "$here/merge-pr.sh"; sed -n '/^cloud_safe_files()/,/^}/p' "$here/cloud-run.sh")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
logmain="$tmp/main"
dry=false
stack() { kept=("$@"); }
install() { :; }
resolve() { :; }
report_fail() { :; }
merge_kept() { merged="$merged $*"; }
failed_files() { echo e2e/x.e2e.ts; }
rerun_e2e() { $e2e_rerun_passes; }
reviewed_only() { return 1; }
check_main() { :; }
batch_touches() { [ "$1" = main-sha ] || echo "batch_touches got $1" >>"$tmp/err"; $touches; }
base=main-sha
touches=false
blame_passes() { return 0; }
pr_files() { [ "$1" = "$suspect" ] && echo apps/web/src/a.ts || echo docs/n.md; }
suspect=none
timed_out=false
ran_out() { $timed_out; }
stage() {
  stages=$((stages + 1))
  logbase="$tmp/try$stages"
  rm -f "$logbase.failed"
  : >"$logbase.e2e.log"
  echo '  1 passed (1s)' | tee "$logbase.e2e1.log" >"$logbase.e2e2.log"
  should_fail || return 0
  ! $timed_out || return 1
  echo "$fail_part" >"$logbase.failed"
  printf ' FAIL  src/x.test.ts > a > b\n      Tests  1 failed | 9 passed (10)\n' >"$logbase.$fail_part.log"
  return 1
}
batch() {
  local n="$1" i
  prs=() heads=() queue=()
  for ((i = 0; i < n; i++)); do prs[i]=$((1000 + i)); heads[i]="h$i"; queue+=("$i"); done
  stages=0 merged="" failed_prs="" retry_flaky=true
  land "${queue[@]}" >/dev/null 2>&1
}
sorted() { tr ' ' '\n' <<<"$1" | grep . | sort -n | tr '\n' ' '; }
fails=0
expect() { [ "$2" = "$3" ] && echo "ok $1" || { echo "FAIL $1: got '$2', want '$3'"; fails=1; }; }
all_but() { local i out=""; for ((i = 0; i < $1; i++)); do [ "$i" = "$2" ] || out="$out $i"; done; sorted "$out"; }

should_fail() { case " ${kept[*]} " in *" 5 "*) return 0 ;; esac; return 1; }
fail_part=check
batch 16
expect "real unit failure merges the rest" "$(sorted "$merged")" "$(all_but 16 5)"
expect "real unit failure blames only its PR" "$(sorted "$failed_prs")" "$(sorted "1005")"
expect "real unit failure splits in half" "$([ "$stages" -le 10 ] && echo yes || echo "no, $stages stages")" yes

should_fail() { [ "$stages" -eq 1 ]; }
batch 8
expect "unit flake merges the batch" "$(sorted "$merged")" "$(all_but 8 -1)"
expect "unit flake retries the batch once" "$stages" 2

fail_part=e2e e2e_rerun_passes=true
batch 8
expect "e2e flake merges the batch" "$(sorted "$merged")" "$(all_but 8 -1)"
expect "e2e flake reruns only its files" "$stages" 1

e2e_rerun_passes=false
batch 8
expect "an e2e failure no PR causes alone merges the batch" "$(sorted "$merged")" "$(all_but 8 -1)"
expect "an e2e failure no PR causes alone does not split" "$stages" 1
e2e_rerun_passes=true

e2e_rerun_passes=false
batch 1
expect "a lone PR failing only e2e files it does not change merges" "$(sorted "$merged")" "0 "
touches=true
batch 1
expect "a lone PR failing e2e files it changes is not merged" "$merged" ""
touches=false e2e_rerun_passes=true

touches=true
batch 8
expect "a flake in a file the batch changed is not merged past" "$([ "$stages" -gt 1 ] && echo split || echo merged)" split
expect "the guard compares against main" "$(cat "$tmp/err" 2>/dev/null)" ""
touches=false

fail_part=check suspect=5
should_fail() { case " ${kept[*]} " in *" 5 "*) return 0 ;; esac; return 1; }
batch 16
expect "a unit failure lands the PRs outside its folder first" "$(sorted "$merged")" "$(all_but 16 5)"
expect "a unit failure tests its suspect alone" "$(sorted "$failed_prs")" "$(sorted "1005")"
expect "a unit failure with one suspect takes 3 stages" "$stages" 3
suspect=none

should_fail() { [ "${#kept[@]}" -gt 1 ]; }
batch 4
expect "no split below one PR" "$(sorted "$failed_prs")" ""

should_fail() { return 0; }
timed_out=true
batch 8
expect "a batch that ran out of time is not split" "$stages" 1
expect "a batch that ran out of time merges nothing" "$merged" ""
expect "a batch that ran out of time names all its PRs" "$(sorted "$failed_prs")" "$(all_but 8 -1 | tr ' ' '\n' | grep . | sed 's/^/100/' | tr '\n' ' ')"
timed_out=false

fast_first() (
  heads=() root="$tmp" said=""
  git() { echo main-sha; }
  pr_files() { case "$1" in 1 | 4) echo scripts/a.sh ;; *) echo packages/core/src/a.ts ;; esac; }
  land() { [ $# -eq 0 ] || said="$said[$*]"; }
  land_fast_first "$@"
  echo "$said"
)
expect "PRs GitHub may decide land before the rest" "$(fast_first 0 1 2 3 4)" "[0 2 3][1 4]"
expect "a batch of one kind lands together" "$(fast_first 0 2 3)" "[0 2 3]"
expect "a batch of only scripts lands together" "$(fast_first 1 4)" "[1 4]"

eval "$(sed -n '/^failed_tests()/,/^}/p;/^report_fail()/,/^}/p;/^merged_head()/p;/^screen_of()/,/^}/p;/^hidden_note()/,/^}/p;/^raise_merged()/,/^}/p' "$here/merge-pr.sh")"
report() {
  (
    set -euo pipefail
    logdir="$tmp/logdir" verify_dir="$tmp/verify" root="$tmp" dry=false
    mkdir -p "$verify_dir/.git" "$verify_dir/verdicts"
    git() { echo abc1234; }
    gh() { :; }
    : >"$tmp/empty.log"
    report_fail 1634 headsha "It fails local CI alone." "$tmp/empty.log" 2>/dev/null
    echo survived
  )
}
expect "report_fail survives a log with no failed tests" "$(report)" survived
expect "report_fail writes a FAIL verdict the next run skips" "$(head -n 1 "$tmp/logdir/verdicts/headsha.md" 2>/dev/null)" "Verdict: FAIL"
printf '> test\n\033[31m FAIL \033[39m src/a/b.test.ts > suite > adds cents\n Test Files  1 failed\nnpm error workspace @x/core\nnpm error location /tmp/w/packages/core\n' >"$tmp/check.log"
(
  logdir="$tmp/logdir2" verify_dir="$tmp/none" root="$tmp" dry=false
  git() { echo abc1234; }
  gh() { :; }
  report_fail 1635 vsha "It fails local CI alone." "$tmp/empty.log" "$tmp/check.log" 2>/dev/null
)
expect "report_fail lists vitest failures with their workspace" "$(grep -F 'b.test.ts' "$tmp/logdir2/verdicts/vsha.md" 2>/dev/null)" "packages/core/src/a/b.test.ts > suite > adds cents"
printf '  1) [chromium] \xe2\x80\xba e2e/holdout/feat/secret.e2e.ts:3:1 \xe2\x80\xba hidden name\n FAIL  src/holdout/secret.test.ts > hidden name\n' >"$tmp/hidden.log"
(
  logdir="$tmp/logdir3" verify_dir="$tmp/none" root="$tmp" dry=false
  git() { echo abc1234; }
  gh() { case "$*" in *.merged*) echo hsha ;; *-f\ title=*) echo "$*" >"$tmp/issue" ;; esac; }
  report_fail 1636 hsha "It fails local CI alone." "$tmp/hidden.log" "$tmp/check.log" 2>/dev/null
)
expect "the issue names the failing file, head and main" "$(grep -c -e 'packages/core/src/a/b.test.ts' -e 'Head hsha, main abc1234' "$tmp/issue" 2>/dev/null)" 2
expect "the issue holds no hidden test name or path" "$(sed 's/a hidden check failed//' "$tmp/issue" 2>/dev/null | grep -ciE 'holdout|hidden|secret')" 0
printf '  1) [chromium] \xe2\x80\xba e2e/open.e2e.ts:1:1 \xe2\x80\xba shows the total\n  2) [chromium] \xe2\x80\xba e2e/holdout/budget-made-up/quartz.e2e.ts:3:1 \xe2\x80\xba purple walrus\n' >"$tmp/mixed.log"
printf ' FAIL  src/holdout/lantern.test.ts > velvet otter\n' >"$tmp/hidden-unit.log"
(
  logdir="$tmp/logdir4" verify_dir="$tmp/none" root="$tmp" dry=false prs=(1637) features=("budget-made-up ")
  git() { echo abc1234; }
  gh() { case "$*" in *.merged*) echo msha ;; *-f\ title=*) echo "$*" >"$tmp/public.issue" ;; */comments\ -f*) echo "$*" >"$tmp/public.comment" ;; esac; }
  report_fail 1637 msha "Alone it fails e2e/open.e2e.ts, which pass on main." "$tmp/mixed.log" "$tmp/hidden-unit.log" 2>/dev/null
)
invented='holdout|made.up|quartz|walrus|lantern|velvet'
for text in comment issue; do
  expect "the $text holds no hidden test name, file or path" "$(grep -ciE "$invented" "$tmp/public.$text" 2>/dev/null)" 0
  expect "the $text says a hidden check failed, by screen" "$(grep -c 'a hidden check failed (screen: budget)' "$tmp/public.$text" 2>/dev/null)" 1
done
expect "the comment still names the open test and file" "$(grep -c 'shows the total' "$tmp/public.comment") $(grep -c 'Alone it fails e2e/open.e2e.ts, which pass on main' "$tmp/public.comment")" "1 1"
expect "the verdict file keeps the full names" "$(grep -cE 'purple walrus|velvet otter' "$tmp/logdir4/verdicts/msha.md")" 2
(
  logdir="$tmp/logdir5" verify_dir="$tmp/none" root="$tmp" dry=false prs=(1638) features=("budget-made-up ")
  git() { echo abc1234; }
  gh() { case "$*" in *.merged*) echo '{"message":"Server Error"}'; return 1 ;; *-f\ title=*) echo "$*" >"$tmp/unread.issue" ;; esac; }
  report_fail 1638 usha "It fails local CI alone." "$tmp/empty.log" 2>/dev/null
)
expect "a PR GitHub cannot show raises no merged issue" "$([ -e "$tmp/unread.issue" ] && echo raised || echo none)" none
noted() (
  prs=(1) features=("$1 ")
  eval "$(sed -n '/^screen_of()/,/^}/p; /^hidden_note()/,/^}/p' "$here/merge-pr.sh")"
  hidden_note 1 "${2:-}"
)
expect "a telling feature name shows only its screen" "$(noted transactions-split-refunds)" "a hidden check failed (screen: transactions)"
expect "a feature name with no screen is left out" "$(noted refund-rounding)" "a hidden check failed"
expect "the screen comes from the check that failed" "$(noted refund-rounding 'e2e/holdout/cash-flow-carry/q.e2e.ts')" "a hidden check failed (screen: cash flow)"
printf ' FAIL  src/holdout/lantern.test.ts > reads velvet-otter.test.ts\n' >"$tmp/titled.log"
(
  logdir="$tmp/logdir6" verify_dir="$tmp/none" root="$tmp" dry=false prs=(1639) features=("made-up ")
  git() { echo abc1234; }
  gh() { case "$*" in *.merged*) echo tsha ;; *-f\ title=*) echo "$*" >"$tmp/titled.issue" ;; esac; }
  report_fail 1639 tsha "It fails local CI alone." "$tmp/titled.log" 2>/dev/null
)
expect "a file named in a hidden test title stays hidden" "$(grep -c 'a hidden check failed' "$tmp/titled.issue") $(grep -c 'velvet' "$tmp/titled.issue")" "1 0"
(
  set -euo pipefail
  logdir="$tmp/logdir7" verify_dir="$tmp/none" root="$tmp" dry=false prs=(1640) features=("")
  git() { echo abc1234; }
  gh() { case "$*" in *.merged*) echo lsha ;; *state=open*) echo '{"message":"Server Error"}'; return 1 ;; *-f\ title=*) echo "$*" >"$tmp/unlisted.issue" ;; esac; }
  report_fail 1640 lsha "It fails local CI alone." "$tmp/empty.log" 2>/dev/null
)
expect "an unreadable issue list still raises the issue" "$([ -e "$tmp/unlisted.issue" ] && echo raised || echo none)" raised
expect "failed_files returns 0 when no file is named" "$(set -o pipefail; eval "$(sed -n '/^importers()/,/^}/p; /^failed_files()/,/^}/p' "$here/merge-pr.sh")"; failed_files "$tmp/empty.log"; echo $?)" 0
eval "$(sed -n '/^verified_on_main()/,/^}/p; /^e2e_part()/,/^}/p; /^took()/,/^}/p' "$here/merge-pr.sh")"
vd="$tmp/vd"; mkdir -p "$vd/verdicts"
verified() {
  (
    verify_dir="$vd" base=aaaa1111bbbb heads=(dddd) features=("$1") work="$tmp"
    verdict_of() { echo PASS; }
    git() { return 1; }
    verified_on_main 0 && echo yes || echo no
  )
}
printf 'testing dddd merged with main aaaa111\ncheck rc=0 80s\ncore_holdout rc=0 2s\nholdout_chromium rc=1 30s\n' >"$vd/verdicts/dddd.feat.done"
expect "a PASS with check and unit holdouts on this main skips them" "$(verified feat)" yes
expect "a feature without its own verifier run is not skipped" "$(verified "feat other")" no
printf 'testing dddd merged with main ccc2222\ncheck rc=0 80s\n' >"$vd/verdicts/dddd.feat.done"
expect "a run on an older main is not skipped" "$(verified feat)" no
printf 'testing dddd merged with main aaaa111\ncheck rc=1 80s\n' >"$vd/verdicts/dddd.feat.done"
expect "a failed check is not skipped" "$(verified feat)" no
rm -f "$vd/verdicts/dddd.feat.done"
expect "no verifier run is not skipped" "$(verified feat)" no

shards() {
  (
    work="$tmp/w" logbase="$tmp/sh" e2e_workers=3
    npx() { echo "$*" >>"$tmp/shards.args"; echo "port $E2E_PORT dir $(basename "$(cd ../.. && pwd)") $*" | grep -oE 'port [0-9]+ dir [^ ]+|--shard=[0-9]/2'; [ "$E2E_PORT" != 101 ]; }
    mkdir -p "$work-e2e/apps/web" "$work-e2e2/apps/web"
    e2e_part 100 >"$tmp/shards.out"; echo "rc $?"
  )
}
expect "a failing shard fails the e2e part" "$(shards)" "rc 1"
expect "two shards run on their own copies and ports" "$(tr '\n' ' ' <"$tmp/shards.out")" "port 101 dir w-e2e --shard=1/2 port 102 dir w-e2e2 --shard=2/2 "
expect "each shard retries once and traces the retry" "$(grep -c -- '--retries=1 .*--trace on-first-retry ' "$tmp/shards.args")" 2
expect "each shard says how long it took, passed or failed" "$(sed -E 's/[0-9]+s\./Ns./' "$tmp/sh.times" | sort | tr '\n' ' ')" "Playwright shard 1 of 2 took Ns. Playwright shard 2 of 2 took Ns. "
tiers() {
  (
    root="$tmp/repo"; rm -rf "$root"; mkdir -p "$root/packages/core/src/telemetry"
    eval "$(sed -n '/^budget_files=/p; /^test_files=/p; /^test_count()/p; /^weakened_tests()/,/^}/p' "$here/merge-pr.sh")"
    f="$root/packages/core/src/telemetry/tiers.ts"
    command git -C "$root" init -q && printf '"a.open": "inPlace",\n"b.open": "route",\n' >"$f"
    command git -C "$root" add -A && command git -C "$root" -c user.name=t -c user.email=t@t commit -qm a
    printf '%s' "$1" >"$f"
    [ -z "${2:-}" ] || command git -C "$root" mv packages/core/src/telemetry/tiers.ts "$2"
    command git -C "$root" -c user.name=t -c user.email=t@t commit -qam b
    weakened_tests HEAD~1 HEAD | grep -c "action budgets"
  )
}
expect "a new tier entry is new coverage" "$(tiers $'"a.open": "inPlace",\n"b.open": "route",\n"c.open": "inPlace",\n')" 0
expect "a changed tier entry is flagged" "$(tiers $'"a.open": "route",\n"b.open": "route",\n')" 1
expect "a removed tier entry is flagged" "$(tiers $'"a.open": "inPlace",\n')" 1
expect "a tier file moved to another name is flagged" "$(tiers $'"a.open": "inPlace",\n"b.open": "route",\n' limits.ts)" 1
eval "$(sed -n '/^stop_strays()/p' "$here/merge-pr.sh")"
mkdir -p "$tmp/w-e2e"
(cd "$tmp/w-e2e" && exec -a "$tmp/w-e2e/vite" sleep 30) &
stray=$!
other_dir="$(mktemp -d)"
(exec -a "$other_dir/vite" sleep 30) &
other=$!
sleep 0.2
stop_strays "$tmp/w"
sleep 0.2
expect "cleanup stops a server left running in the run's worktree" "$(kill -0 $stray 2>/dev/null && echo alive || echo stopped)" stopped
expect "cleanup leaves other servers running" "$(kill -0 $other 2>/dev/null && echo alive || echo stopped)" alive
kill $other 2>/dev/null; rm -rf "$other_dir"
eval "$(sed -n '/^unit_specs()/,/^}/p; /^check_part()/,/^}/p' "$here/merge-pr.sh")"
check_alone() {
  (
    work="$tmp/cw" logbase="$tmp/cw/log"
    mkdir -p "$work/packages/core" "$work/scripts"
    echo '{"scripts":{"test":"vitest run && echo rest-ran >>../../ran"}}' >"$work/packages/core/package.json"
    : >"$work/ran"
    npm() {
      case "$*" in
        "run check") printf '\033[31m FAIL \033[39m src/s.test.ts > scale > in time\n%s\nnpm error location /tmp/x/packages/core\n%s' "$summary" "$extra" >"$logbase.check.log"; return 1 ;;
        "run build") echo build >>"$work/ran" ;;
      esac
    }
    npx() { echo "$PWD $*" >>"$work/ran"; $alone_passes; }
    bash() { echo "bash $*" >>"$work/ran"; }
    node() { command node "$@"; }
    check_part >/dev/null 2>&1 && echo pass || echo fail
  )
}
summary="      Tests  1 failed | 9 passed (10)"
alone_passes=true extra=""
expect "a unit test that fails under load and passes alone passes check" "$(check_alone)" pass
expect "check reruns the rest of the workspace test, the script tests and the build" "$(grep -c 'rest-ran\|scripts/merge-pr.test.sh\|^build' "$tmp/cw/ran")" 3
expect "check runs the failed file alone in its workspace" "$(grep -c 'packages/core vitest run src/s.test.ts' "$tmp/cw/ran")" 1
alone_passes=false
expect "a unit test that fails alone fails check" "$(check_alone)" fail
alone_passes=true extra=$'npm error location /tmp/x/apps/api\n'
expect "a workspace that failed without a failed test fails check" "$(check_alone)" fail
summary=$'HookTimeoutError: Hook timed out in 10000ms.\n Test Files  1 failed | 9 passed (10)\n      Tests  10 passed (10)' extra=""
expect "a unit file whose hook times out under load and passes alone passes check" "$(check_alone)" pass
expect "no PR waits on an owner flag" "$(grep -c 'Rerun with --owner-approved' "$here/merge-pr.sh")" 0
expect "every PR needs a verifier PASS, scripts-only ones too" "$(grep -c 'touches_product' "$here/merge-pr.sh")" 0
expect "--ready still accepts the retired flag" "$(grep -c 'never --owner-approved' "$here/merge-pr.sh")" 0
expect "the merge path runs no Swift step, it only reads GitHub's iPhone run" "$(grep -ciE 'swift|xcodebuild|xcrun' "$here/merge-pr.sh")" 0
eval "$(sed -n '/^status()/p' "$here/merge-pr.sh")"
merge_id_line="$(grep '^merge_id=' "$here/merge-pr.sh")"
expect "MERGE_HOST names the lock holder" "$(MERGE_HOST=lane-abc; eval "$merge_id_line"; echo "${merge_id%-*-*}")" lane-abc
expect "without MERGE_HOST the lock carries the host name" "$(unset MERGE_HOST; eval "$merge_id_line"; echo "${merge_id%-*-*}")" "$(hostname)"
eval "$(sed -n '/^copy_tree()/,/^}/p' "$here/merge-pr.sh")"
copied="$(mktemp -d)"
mkdir -p "$copied/from/sub" && echo hi >"$copied/from/sub/file" && ln -s sub "$copied/from/link"
gnu_cp() { [ "$1" != -cR ] || { mkdir -p "$3"; return 1; }; command cp "$@"; }
expect "a tree is copied when cp has no clone flag" "$(cp() { gnu_cp "$@"; }; copy_tree "$copied/from" "$copied/to" && cat "$copied/to/sub/file" && readlink "$copied/to/link" | tr -d '\n')" "hi
sub"
expect "every tree copy has that fallback" "$(grep -c 'cp -cR' "$here/merge-pr.sh")" 1
eval "$(sed -n '/^is_gate_file()/,/^}/p' "$here/merge-pr.sh")"
expect "a lane brief is a gate file" "$(is_gate_file docs/lanes/fixer.md && echo yes || echo no)" yes
expect "other docs are not gate files" "$(is_gate_file docs/decisions.md && echo yes || echo no)" no
ready_filter="$(sed -n "/open_prs=/s/.*--jq '\\(.*\\)' | sort.*/\\1/p" "$here/merge-pr.sh")"
ready_list='[{"number":1,"draft":false,"labels":[]},{"number":2,"draft":false,"labels":[{"name":"needs-lead"}]},{"number":3,"draft":true,"labels":[]},{"number":4,"draft":false,"labels":[{"name":"flaky"}]}]'
expect "--ready skips drafts and needs-lead PRs" "$(jq -r "$ready_filter" <<<"$ready_list" | tr '\n' ' ')" "1 4 "
expect "a PR named by number is refused while it waits for the lead" "$(grep -c '"\$waiting" = "false" \] ||.*needs-lead' "$here/merge-pr.sh")" 1
expect "a refused commit status does not stop the run" "$(gh() { return 1; }; verdict_note() { :; }; status h1 pending x 2>/dev/null && echo ok || echo stopped)" ok
eval "$(sed -n '/^lock_file()/p; /^write_remote_lock()/,/^}/p; /^take_remote_lock()/,/^}/p; /^refresh_remote_lock()/,/^}/p; /^release_remote_lock()/,/^}/p; /^beat_remote_lock()/,/^}/p; /^beat_clone()/,/^}/p' "$here/merge-pr.sh")"
command git init -q --bare -b main "$tmp/lock.git"
command git clone -q "$tmp/lock.git" "$tmp/seed" 2>/dev/null
command git -C "$tmp/seed" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init && command git -C "$tmp/seed" push -q origin main
lane() { command git clone -q "$tmp/lock.git" "$tmp/$1" && command git -C "$tmp/$1" config user.name t && command git -C "$tmp/$1" config user.email t@t; }
remote_has() { command git -C "$tmp/seed" pull -q >/dev/null 2>&1; cut -d' ' -f2- "$tmp/seed/locks/merge" 2>/dev/null || echo none; }
lane a; lane b
remote_lock_ttl=600
lock_try() { (verify_dir="$tmp/$1" merge_id="$1" holding_remote=false; take_remote_lock 2>/dev/null && echo took || echo held); }
expect "a free merge lock is taken" "$(lock_try a)" took
expect "the taken lock reaches the verify repo" "$(remote_has)" a
expect "a lock held by another run is respected" "$(lock_try b)" held
mkdir -p "$tmp/seed/locks" && echo "$(($(date +%s) - 700)) a" >"$tmp/seed/locks/merge" && command git -C "$tmp/seed" -c user.name=t -c user.email=t@t commit -qam stale && command git -C "$tmp/seed" push -q
expect "a stale lock is taken over" "$(lock_try b)" took
expect "a release removes only the run's own lock" "$(verify_dir="$tmp/a" merge_id=a holding_remote=true; release_remote_lock; remote_has)" b
expect "a release removes the lock" "$(verify_dir="$tmp/b" merge_id=b holding_remote=true; release_remote_lock; remote_has)" none
seed_lock() { mkdir -p "$tmp/seed/locks" && echo "$1" >"$tmp/seed/locks/merge" && command git -C "$tmp/seed" add locks/merge && command git -C "$tmp/seed" -c user.name=t -c user.email=t@t commit -qm seed && command git -C "$tmp/seed" push -q; }
lock_age() { command git -C "$tmp/seed" pull -q >/dev/null 2>&1; echo $(($(date +%s) - $(cut -d' ' -f1 "$tmp/seed/locks/merge"))); }
seed_lock "$(($(date +%s) - 500)) a"
(verify_dir="$tmp/a" merge_id=a; beat_clone "$tmp/a-beat" >/dev/null 2>&1 && beat_remote_lock "$tmp/a-beat")
expect "a heartbeat refreshes the run's own lock" "$([ "$(lock_age)" -lt 60 ] && echo fresh || echo stale)" fresh
seed_lock "$(($(date +%s) - 500)) b"
expect "a heartbeat stops once another run holds the lock" "$(merge_id=a; beat_remote_lock "$tmp/a-beat" && echo beat || echo stopped)" stopped
expect "a heartbeat leaves another run's lock alone" "$(remote_has)" b
expect "a dead run's lock goes stale within 10 minutes" "$(grep -c 'MERGE_LOCK_TTL:-600}' "$here/merge-pr.sh")" 1
own_fault() (
  eval "$(sed -n '/^script_tests()/,/^}/p; /^lane_fault()/,/^}/p; /^land()/,/^}/p' "$here/merge-pr.sh")"
  box="$(mktemp -d)" && work="$box/work" && logbase="$box/log" && logmain="$box/log" && dry=false
  command git init -q -b main "$work" && mkdir "$work/scripts" && cd "$work" || exit
  commit() { command git add -A && command git -c user.name=t -c user.email=t@t commit -qm "$1"; }
  echo "exit $1" >scripts/a.test.sh && commit base && base="$(command git rev-parse HEAD)"
  echo "exit $2" >scripts/a.test.sh && echo x >x && commit "pull request" && batch_head="$(command git rev-parse HEAD)"
  prs=(7) heads=(h7) failed_prs=""
  stack() { kept=("$@"); }
  stage() { echo check >"$logbase.failed"; echo "${3:-FAIL a script test}" >"$logbase.check.log"; return 1; }
  verified_on_main() { return 1; }
  flaky_batch() { return 1; }
  batch_touches() { return 0; }
  suspects() { :; }
  resolve() { echo "status $2" >>"$box/said"; }
  report_fail() { echo "FAIL on $1" >>"$box/said"; }
  : >"$box/said"
  (land 0) >"$box/out" 2>&1
  echo "rc=$? $(tr '\n' ' ' <"$box/said")$([ "$(command git rev-parse HEAD)" = "$batch_head" ] && echo kept)"
)
expect "scripts that fail on main too stop the run and fail no PR" "$(own_fault 1 1 | sed 's/ kept$//')" "rc=70 status error"
expect "a PR that breaks a script test is still failed" "$(own_fault 0 1 | grep -c 'FAIL on 7')" 1
expect "checking the scripts on main leaves the batch in place" "$(own_fault 0 1 | grep -c 'kept$')" 1
fix_behind_fault() (
  eval "$(sed -n '/^script_tests()/,/^}/p; /^lane_fault()/,/^}/p; /^land()/,/^}/p; /^land_fast_first()/,/^}/p' "$here/merge-pr.sh")"
  box="$(mktemp -d)" && work="$box/work" root="$box/work" logbase="$box/log" logmain="$box/log" dry=false
  command git init -q -b main "$work" && mkdir "$work/scripts" && cd "$work" || exit
  echo "exit 1" >scripts/a.test.sh && command git add -A && command git -c user.name=t -c user.email=t@t commit -qm base
  command git update-ref refs/remotes/origin/main HEAD
  prs=(7 8) heads=(h7 h8) failed_prs="" merged="" fixer="$1"
  pr_files() { [ "$1" = 1 ] && echo scripts/a.test.sh || echo apps/web/src/a.ts; }
  stack() { kept=("$@"); }
  stage() {
    case " ${kept[*]} " in *" $fixer "*) return 0 ;; esac
    echo check >"$logbase.failed"
    echo "FAIL a script test" >"$logbase.check.log"
    return 1
  }
  verified_on_main() { return 1; }
  flaky_batch() { return 1; }
  resolve() { :; }
  (
    land_fast_first 0 1 >/dev/null 2>&1
    echo "merged$merged, not merged$failed_prs"
  )
  echo "rc=$?"
)
expect "a fix for broken script tests still lands behind the fast batch" "$(fix_behind_fault 1 | tr '\n' ' ')" "merged 1, not merged 7 rc=0 "
expect "broken script tests with no fix queued still stop the run" "$(fix_behind_fault 9 | tr '\n' ' ')" "rc=70 "
expect "--ready stops at once when the lane itself is broken" "$(grep -c '"\$code" -ne 70 \] || exit 70' "$here/merge-pr.sh")" 1
for fn in shadow_push shadow_record; do eval "$(sed -n "/^$fn()/,/^}/p" "$here/merge-pr.sh")"; done
shadow_run() (
  eval "$(sed -n "/^checks_finished()/p; /^stage()/,/^}/p" "$here/merge-pr.sh")"
  shadowed_sha=""
  box="$(mktemp -d)" && work="$box/work" && verify_dir="$box/verify" && base=base1 && dry="${DRY:-false}" && logbase="$box/log" && merge_id=lane-abc-1-2
  prs=(11 12) && kept=(0 1)
  mkdir -p "$work" "$verify_dir"
  : >"$box/calls"
  timeout() { shift; "$@"; }
  git() { echo "git $*" >>"$box/calls"; case "$*" in *"push -q origin HEAD:refs"*) return "${PUSH_RC:-0}" ;; *rev-parse*) echo abc123 ;; *verify*push*) return "${RECORD_RC:-0}" ;; esac; }
  install() { echo install >>"$box/calls"; }
  test_batch() { [ -z "${FAILS:-}" ] || echo "$FAILS" >"$logbase.failed"; return "${STAGE_RC:-0}"; }
  cloud_mode() { echo local; }
  cloud_settled() { echo none; }
  code=0
  for _ in $(seq "${ROUNDS:-1}"); do stage >/dev/null || code=$?; done
  [ "${1:-}" != order ] || { sed -n 's/^install$/install/p; s/.*HEAD:refs.*/push/p' "$box/calls" | tr '\n' ' ' | sed 's/ $//'; return; }
  echo "rc=$code pushed=$(grep -c 'HEAD:refs/heads/shadow/' "$box/calls" 2>/dev/null || true)"
  cat "$verify_dir"/shadow/*.txt 2>/dev/null | grep -E "^(prs|lane|failed|sha):"
)
expect "shadow mode is off unless asked for" "$(shadow_run | head -1)" "rc=0 pushed=0"
expect "shadow mode records a passing batch" "$(MERGE_SHADOW=1 shadow_run | tr '\n' ';')" "rc=0 pushed=1;sha: abc123;prs: 11 12;lane: pass;failed: none;"
expect "shadow mode records what failed and keeps the lane's answer" "$(MERGE_SHADOW=1 STAGE_RC=1 FAILS=e2e shadow_run | tr '\n' ';')" "rc=1 pushed=1;sha: abc123;prs: 11 12;lane: fail;failed: e2e;"
expect "a refused shadow push does not change the lane's answer" "$(MERGE_SHADOW=1 PUSH_RC=1 shadow_run | tr '\n' ';')" "rc=0 pushed=1;"
expect "a refused record does not change the lane's answer" "$(MERGE_SHADOW=1 RECORD_RC=1 shadow_run | head -1)" "rc=0 pushed=1"
expect "packages are installed before the push, since the pre-push check needs them" "$(MERGE_SHADOW=1 shadow_run order)" "install push"
expect "a dry run pushes nothing" "$(MERGE_SHADOW=1 DRY=true shadow_run | head -1)" "rc=0 pushed=0"
expect "a retry of the same batch is not recorded twice" "$(MERGE_SHADOW=1 ROUNDS=2 shadow_run | head -1)" "rc=0 pushed=1"
expect "only the shadow wrapper tests a batch" "$(sed '/^stage()/,/^}/d; /^cloud_stage()/,/^}/d' "$here/merge-pr.sh" | grep -cE '(^|[ (])test_batch( |$)')" 0
ready_rounds() (
  unset MERGE_PR_STATE
  box="$(mktemp -d)" && mkdir "$box/bin"
  g() { command git -C "$box/run" -c user.name=t -c user.email=t@t "$@"; }
  command git init -q --bare -b main "$box/remote.git" && command git clone -q "$box/remote.git" "$box/run" 2>/dev/null
  mkdir "$box/run/scripts" && cp "$here/merge-pr.sh" "$here/cloud-run.sh" "$box/run/scripts/" && g add -A && g commit -qm one && g push -q origin HEAD:main
  command git clone -q "$box/remote.git" "$box/other"
  cat >"$box/bin/gh" <<GH
#!/usr/bin/env bash
echo round >>"$box/rounds"
[ "\$(grep -c . "$box/rounds")" -le 2 ] || exit 0
echo 1 >"\$MERGE_PR_STATE/merged"
echo x >>"$box/other/$1"
cd "$box/other" && git add -A && git -c user.name=t -c user.email=t@t commit -qm next && git push -q origin HEAD:main
GH
  chmod +x "$box/bin/gh"
  cd "$box/run" && PATH="$box/bin:$PATH" bash scripts/merge-pr.sh --ready >"$box/out" 2>&1
  echo "rc=$? rounds=$(grep -c . "$box/rounds") $(grep -c 'The scripts changed on main' "$box/out")"
)
expect "--ready keeps going while the scripts on main stay the same" "$(ready_rounds notes.md)" "rc=0 rounds=3 0"
expect "--ready stops after a round that changed the scripts on main" "$(ready_rounds scripts/merge-pr.sh)" "rc=75 rounds=1 1"
early_exit() {
  {
    echo 'set -euo pipefail; stage_pid="" watchdog_pid="" heartbeat_pid="" work="" pending=" " logmain=x holding_lock=false holding_remote=false'
    sed -n '/^cleanup()/,/^}/p' "$here/merge-pr.sh"
    echo 'trap cleanup EXIT; exit 1'
  } >"$tmp/early.sh"
  bash "$tmp/early.sh" >"$tmp/early" 2>&1
  echo "rc=$? $(cat "$tmp/early")"
}
expect "a run with nothing to merge cleans up before the lock code is read" "$(early_exit)" "rc=1 Local CI log: x.log"
lock_wait() (
  unset MERGE_PR_STATE
  box="$(mktemp -d)" && mkdir "$box/bin" "$box/pr" "$box/unreadable"
  g() { command git -C "$box/$1" -c user.name=t -c user.email=t@t "${@:2}"; }
  for repo in remote verify-remote; do command git init -q --bare -b main "$box/$repo.git"; done
  command git clone -q "$box/remote.git" "$box/run" 2>/dev/null
  command git clone -q "$box/verify-remote.git" "$box/verify" 2>/dev/null
  command git -C "$box/verify" config user.name t && command git -C "$box/verify" config user.email t@t
  mkdir -p "$box/run/scripts" "$box/run/apps/web" "$box/verify/locks" "$box/verify/verdicts"
  cp "$here/merge-pr.sh" "$here/cloud-run.sh" "$box/run/scripts/"
  mkdir "$box/run/apps/web/e2e" && touch "$box/run/apps/web/e2e/x.e2e.ts" "$box/run/package-lock.json"
  echo 1 >"$box/run/.nvmrc"
  cat >"$box/verify/demo-year.sh" <<'YEAR'
use_demo_year() {
  [ -z "${NOYEAR:-}" ] || return 1
  local dir file
  shift
  for dir; do for file in "$dir"/*.ts; do grep -q shifted "$file" || echo shifted >>"$file"; done; done
}
YEAR
  [ -z "${YEARFILE:-}" ] || eval "$YEARFILE"
  [ -z "${PAIR:-}${TRIO:-}" ] || touch "$box/run/apps/web/e2e/y.e2e.ts"
  g run add -A && g run commit -qm base && g run push -q origin HEAD:main
  for ((n = 1; n <= ${PRS:-2}; n++)); do
    g run checkout -q --detach "$([ "$n" = 2 ] && [ -n "${STACK:-}" ] && cat "$box/head1" || echo origin/main)" && echo "$n" >"$box/run/file$n" && { [ "$n" != 3 ] || echo three >"$box/run/package-lock.json"; } && { [ "$n" != 1 ] || [ -z "${IOS:-}" ] || { mkdir -p "$box/run/apps/ios" && touch "$box/run/apps/ios/a.swift"; }; } && { [ "$n" != 1 ] || [ -z "${TOUCH:-}" ] || echo changed >>"$box/run/apps/web/e2e/x.e2e.ts"; } && { [ "$n" != 1 ] || [ -z "${PAIR:-}${TRIO:-}" ] || echo changed >>"$box/run/apps/web/e2e/y.e2e.ts"; } && g run add -A && g run commit -qm "pr $n"
    head="$(g run rev-parse HEAD)"
    echo "$head" >"$box/head$n"
    g run push -q origin "HEAD:refs/pull/$n/head"
    echo "Verdict: PASS" >"$box/verify/verdicts/$head.md"
    jq -n --arg sha "$head" --argjson n "$n" '{number: $n, state: "open", draft: false, title: "fix: pr \($n)", body: "", labels: [], head: {sha: $sha, repo: {full_name: "o/r"}}, base: {repo: {full_name: "o/r"}}}' >"$box/pr/$n.json"
  done
  g run checkout -q main
  echo "$(date +%s) other-lane" >"$box/verify/locks/merge"
  g verify add -A && g verify commit -qm seed && g verify push -q origin HEAD:main
  export BOX="$box"
  cat >"$box/lib" <<'LIB'
set_pr() { jq "$2" "$BOX/pr/$1.json" >"$BOX/pr/$1.new" && mv "$BOX/pr/$1.new" "$BOX/pr/$1.json"; }
git_in() { git -C "$BOX/$1" -c user.name=t -c user.email=t@t "${@:2}"; }
take_lock() {
  git clone -q "$BOX/verify-remote.git" "$BOX/thief" && echo "$(date +%s) other-lane" >"$BOX/thief/locks/merge" &&
    git_in thief commit -qam take && git_in thief push -q
}
land_elsewhere() {
  git_in run fetch -q origin main && git_in run checkout -q --detach origin/main &&
    git_in run merge -q --no-ff --no-edit "$(cat "$BOX/head$1")" && git_in run push -q origin HEAD:main && git_in run checkout -q main
  set_pr "$1" '.state = "closed" | .merged = true'
}
LIB
  cat >"$box/bin/sleep" <<'SLEEP'
#!/usr/bin/env bash
case "$1" in
  60) exec /bin/sleep 20 >/dev/null 2>&1 ;;
  7) echo waited >>"$BOX/calls"; touch "$BOX/ios_done" ;;
  10 | 30)
    . "$BOX/lib"
    [ -e "$BOX/waited" ] || eval "$EVENT"
    touch "$BOX/waited"
    [ "$1" = 30 ] || exec rm -rf "$BOX/run/.git/merge-pr.lock"
    git_in verify pull -q && git_in verify rm -q locks/merge && git_in verify commit -qm unlock && git_in verify push -q ;;
  *) exec /bin/sleep "$@" ;;
esac
SLEEP
  cat >"$box/bin/gh" <<'GH'
#!/usr/bin/env bash
. "$BOX/lib"
all="$*" filter=""
while [ $# -gt 0 ]; do [ "$1" != --jq ] || filter="$2"; shift; done
sha="${all#*head_sha=}" sha="${sha%%&*}"
case "$all" in
  *workflows/ios.yml/runs*) echo "ios-$sha" ;;
  *workflows/ci.yml/runs*) [ -n "${IOS:-}${GITHUB_RUN:-}" ] || exit 1; [ "${GITHUB_RUN:-}" = missing ] || echo "web-$sha" ;;
  *actions/runs/web-*) sha="${all#*runs/web-}"; for job in check "e2e (1)" "e2e (2)" "e2e (3)" "e2e (4)"; do echo "$job|completed|$([ "${GITHUB_RUN:-}" = red ] && echo failure || echo success)|${sha%%/*}"; done ;;
  *actions/runs/ios-*)
    sha="${all#*runs/ios-}"; sha="${sha%%/*}"
    echo "touched|completed|success|$sha"
    if [ -e "$BOX/ios_done" ]; then echo "build|completed|success|$sha"; else echo "build|in_progress||$sha"; fi ;;
  *"pulls?state=open&per_page"*)
    [ ! -e "$BOX/unreadable/list" ] || exit 1
    jq -s 'map(select(.state == "open"))' "$BOX"/pr/*.json | jq -r "$filter" ;;
  *"pulls?state=open"*) jq -s 'map(select(.state == "open"))' "$BOX"/pr/*.json | jq -r "$filter" ;;
  *"-X PUT"*/merge*) n="${all#*pulls/}"; echo "merge ${n%%/*}" >>"$BOX/calls"; land_elsewhere "${n%%/*}" >/dev/null 2>&1; event="MERGING${n%%/*}"; eval "${!event:-}" >/dev/null 2>&1; true ;;
  *"-X POST"*statuses/*) sha="${all#*statuses/}"; state="${all#*state=}"; echo "status ${sha%% *} ${state%% *}" >>"$BOX/calls"; echo "text ${state%% *} ${all#*description=}" >>"$BOX/raised" ;;
  *"issues?state=open"*) [ ! -e "$BOX/issues.json" ] || jq -r "$filter" "$BOX/issues.json" ;;
  "api repos/{owner}/{repo}/issues -f title="*) echo "issue $(tr '\n' ' ' <<<"$all")" >>"$BOX/raised" ;;
  "api repos/{owner}/{repo}/issues/"*"/comments -f body="*) n="${all#*issues/}"; echo "comment ${n%%/*} $(tr '\n' ' ' <<<"${all#*body=}")" >>"$BOX/raised" ;;
  "api repos/{owner}/{repo}/pulls/"*)
    n="${all#*pulls/}"; n="${n%% *}"
    [ ! -e "$BOX/unreadable/$n" ] || exit 1
    [ ! -e "$BOX/unreadable/$n.once" ] || { rm "$BOX/unreadable/$n.once"; exit 1; }
    jq -r "$filter" "$BOX/pr/$n.json" ;;
  *) exit 1 ;;
esac
GH
  cat >"$box/bin/npx" <<'NPX'
#!/usr/bin/env bash
case "$*" in
  *process.execPath*) echo "$3" >>"$BOX/node"; . "$BOX/lib"; eval "${AFTER_LOCK:-}" >/dev/null 2>&1; echo "$BOX/bin/node" ;;
  "playwright test"*)
    broken() { [ -n "${NOLOAD:-}" ] && [ -e e2e/holdout/feat/q.e2e.ts ] && eval "$NOLOAD"; }
    case "$*" in *--list*) pwd >>"$BOX/listed-in"; ! broken || exit 1; exit 0 ;; esac
    ! broken || exit 1
    case "${EMPTY:-}:$*" in ?*:*--shard=2/2*) exit 0 ;; esac
    case "${SKIPS:-}:$*" in ?*:*--shard=2/2*) printf 'Running 1 test using 1 worker\n  1 skipped\n'; exit 0 ;; esac
    case "${ALLFAIL:-}:$*" in ?*:*--shard=*) printf 'Running 1 test using 1 worker\n[1/1] [chromium] \xe2\x80\xba e2e/holdout/feat/q.e2e.ts:1:1 \xe2\x80\xba purple walrus\n' ;; esac
    out="" heads="" n=0
    add() { out="$out    [chromium] \xe2\x80\xba $1 \xe2\x80\xba $2\n"; heads="$heads  1) [chromium] \xe2\x80\xba $1 \xe2\x80\xba $2\n"; n=$((n + 1)); }
    case "${FLAKE:-}:$*" in ?*:*--shard=1/2*) [ ! -e ../../file1 ] || [ ! -e ../../file2 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    case "${BROKEN:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/x.e2e.ts*) add e2e/x.e2e.ts:1:1 x ;; esac
    case "${ONCE:-}:$*" in ?*:*--shard=1/2*) [ ! -e ../../file1 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    case "${SHARED:-}:$*" in ?*:*--shard=1/2*) [ ! -e ../../file1 ] || add e2e/suite.ts:2:28 shared ;; esac
    case "${PAIR:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/x.e2e.ts*) [ ! -e ../../file2 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    case "${PAIR:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/y.e2e.ts*) [ ! -e ../../file1 ] || add e2e/y.e2e.ts:1:1 y ;; esac
    case "${TRIO:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/x.e2e.ts*) [ ! -e ../../file3 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    case "${TRIO:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/y.e2e.ts*) [ ! -e ../../file2 ] || add e2e/y.e2e.ts:1:1 y ;; esac
    case "${OTHER:-}:$*" in ?*:*e2e/x.e2e.ts*) [ -e ../../file2 ] || add e2e/x.e2e.ts:9:1 z ;; esac
    case "${DIES:-}:$*" in ?*:*--reporter=list*) [ -e ../../file2 ] || exit 1 ;; esac
    case "${MINE:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/x.e2e.ts*) [ ! -e ../../file1 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    case "${SILENT:-}:$*" in ?*:*--reporter=list*) exit 0 ;; esac
    case "$*" in *--reporter=list*)
      for id in "e2e/holdout/feat/${HIDDEN_FILE:-q.e2e.ts}:1:1 \xe2\x80\xba purple walrus" 'e2e/x.e2e.ts:1:1 \xe2\x80\xba x' 'e2e/suite.ts:2:28 \xe2\x80\xba shared' 'e2e/y.e2e.ts:1:1 \xe2\x80\xba y'; do
        ran=false
        case " $* " in *" e2e "* | *" ${id%%:*} "*) ran=true ;; *" e2e/holdout "*) case "$id" in e2e/holdout/*) ran=true ;; esac ;; esac
        ! $ran || printf "  \xe2\x9c\x93  1 [chromium] \xe2\x80\xba $id (1ms)\n"
      done ;;
    esac
    case "${GUILTY:-}:$*" in ?*:*--shard=1/2* | ?*:*e2e/x.e2e.ts*) [ ! -e ../../file2 ] || add e2e/x.e2e.ts:1:1 x ;; esac
    if [ -n "${HIDDEN:-}" ] && [ -e e2e/holdout/feat/q.e2e.ts ]; then
      case "$*" in *--shard=* | *e2e/holdout* | *" e2e")
        if eval "$HIDDEN"; then add "e2e/holdout/feat/${HIDDEN_FILE:-q.e2e.ts}:1:1" 'purple walrus'; fi ;;
      esac
    fi
    case "${CRASH:-}:$*" in ?*:*--shard=2/2*) [ "$CRASH" = once ] && [ -e "$BOX/crashed" ] || { touch "$BOX/crashed"; exit 1; } ;; esac
    [ "$n" -eq 0 ] || { printf "$heads  $n failed\n$out"; case "$*" in *--shard=*) [ -n "${ALLFAIL:-}" ] || printf '  1 passed (1s)\n'; printf '%b' "${CUT:-}" ;; *) printf '%b' "${CUT_ALONE:-}" ;; esac; exit 1; }
    case "$*" in *--shard=*) echo "  1 passed (1s)" ;; esac
    case "$*" in *e2e/x.e2e.ts*) echo x >>"$BOX/reruns"; . "$BOX/lib"; event="RERUN$(grep -c . "$BOX/reruns")"; eval "${!event:-}" >/dev/null 2>&1 ;; esac
    [ ! -e "$BOX/e2e_fails" ] || { printf '  1 failed\n    [chromium] \xe2\x80\xba e2e/x.e2e.ts:1:1 \xe2\x80\xba x\n'; exit 1; }
    [ ! -e ../../file2 ] || [ ! -e ../../file3 ] || [ -e ../../file1 ] || { printf '  1 failed\n    [chromium] \xe2\x80\xba e2e/x.e2e.ts:1:1 \xe2\x80\xba x\n'; exit 1; }
    [ ! -e "$BOX/ci_fails" ] || [ -d ../../node_modules ] || exit 1 ;;
esac
NPX
  printf '#!/usr/bin/env bash\nexit 1\n' >"$box/bin/node"
  cat >"$box/bin/npm" <<'NPM'
#!/usr/bin/env bash
if [ "$1" = ci ]; then
  [ ! -e "$BOX/ci_fails" ] || exit 1
  mkdir -p node_modules
  exit 0
fi
[ "$1 $2" = "run check" ] || exit 0
. "$BOX/lib"
echo "tested $(echo file*)" >>"$BOX/calls"
n="$(grep -c '^tested' "$BOX/calls")"
event="DURING$n"
eval "${!event:-}" >/dev/null 2>&1
NPM
  printf '#!/usr/bin/env bash\necho "load averages: 0.00"\n' >"$box/bin/uptime"
  chmod +x "$box/bin/"*
  touch "$box/calls"
  case " $* " in *" --dry-run "*) mkdir "$box/run/.git/merge-pr.lock" && echo "$$ $(ps -o lstart= -p $$ | sed 's/^ *//; s/ *$//')" >"$box/run/.git/merge-pr.lock/pid" ;; esac
  [ -z "${HIDDEN:-}" ] || (. "$box/lib" && mkdir -p "$box/verify/holdout/feat" && touch "$box/verify/holdout/feat/q.e2e.ts" && git_in verify add -A && git_in verify commit -qm holdout && git_in verify push -q && { [ -n "${REVIEWED:-}" ] || set_pr 1 '.labels = [{name: "feature:feat"}]'; }) >/dev/null 2>&1
  for n in ${REVIEWED:-}; do : >"$box/verify/verdicts/$(cat "$box/head$n").${REVIEWED_AS:-feat}.done"; done
  [ -z "${REVIEWED:-}" ] || (. "$box/lib" && git_in verify add -A && git_in verify commit -qm reviewed && git_in verify push -q) >/dev/null 2>&1
  (. "$box/lib" && eval "${BEFORE:-}") >/dev/null 2>&1
  cd "$box/run" && PATH="$box/bin:$PATH" EVENT="$1" VERIFY_DIR="$box/verify" MERGE_HOST=lane CLOUD_PR_WAIT="$([ -n "${IOS:-}" ] && echo 600 || echo 0)" CLOUD_POLL="$([ -n "${IOS:-}" ] && echo 7 || echo 0)" \
    perl -e 'alarm shift; exec @ARGV' "${case_limit:-240}" bash scripts/merge-pr.sh "${@:2}" 2>&1 |
    perl -e 'alarm shift; exec "cat"' "${case_limit:-240}" >"$box/out"
  code="${PIPESTATUS[0]}"
  g verify pull -q >/dev/null 2>&1
  calls="$(cat "$box/calls")"
  for ((n = 1; n <= ${PRS:-2}; n++)); do head="$(cat "$box/head$n")"; calls="${calls//$head/head$n}"; done
  [ -z "$calls" ] || calls="$(tr '\n' ';' <<<"$calls")"
  locks="$([ -e "$box/verify/locks/merge" ] || [ -e "$box/run/.git/merge-pr.lock" ] && echo held || echo free)"
  echo "rc=$code locks=$locks $calls"
  echo "node: $(cat "$box/node" 2>/dev/null | tr '\n' ' ')"
  echo "fails: $(cat "$box/verify/verdicts/"*.md | grep -c '^Verdict: FAIL')"
  cat "$box/out"
  cat "$box/raised" 2>/dev/null
  echo "left: $(grep -e '-main/apps/web$' "$box/listed-in" 2>/dev/null | sort -u | while read -r dir; do [ ! -d "${dir%/apps/web}" ] || echo "${dir%/apps/web}"; done | grep -c .)"
  rm -rf "$box"
)
said() { grep -cE "$1" <<<"$run"; }
untouched="rc=0 locks=free "
both_land="rc=0 locks=free status head1 pending;status head2 pending;tested file1 file2;status head1 success;merge 1;status head2 success;merge 2;"
only_two="rc=0 locks=free status head2 pending;tested file2;status head2 success;merge 2;"

run="$(lock_wait : 1 2)"
expect "PRs that did not change during the wait both land" "$(head -n 1 <<<"$run")" "$both_land"
expect "a run prints its cores and its load" "$(said '^[0-9]+ cores\. Load 0 at the start and 0 at the end\.$')" 1
expect "a run prints how long each half and shard took" "$(said '^(check|e2e|holdout|Playwright shard [12] of 2) took [0-9]+s\.$')" 5
run="$(lock_wait 'land_elsewhere 1' 1)"
expect "a PR merged during the lock wait is not tested or given a status" "$(head -n 1 <<<"$run")" "$untouched"
expect "a PR merged during the lock wait is named" "$(said '^PR 1 is already merged\. Left out\.$')" 1
run="$(lock_wait 'set_pr 1 ".head.sha = \"feedface\""' 1)"
expect "a PR whose head moved during the lock wait is not tested" "$(head -n 1 <<<"$run")" "$untouched"
expect "a moved head is named" "$(said '^PR 1 has a new head\. Left out\.$')" 1
run="$(lock_wait 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"' 1)"
expect "a PR labelled needs-lead during the lock wait is not tested" "$(head -n 1 <<<"$run")" "$untouched"
expect "a new needs-lead label is named" "$(said '^PR 1 got the needs-lead label\. Left out\.$')" 1
run="$(lock_wait 'set_pr 1 ".draft = true"' 1)"
expect "a PR turned into a draft during the lock wait is not tested" "$(head -n 1 <<<"$run")" "$untouched"
expect "a new draft is named" "$(said '^PR 1 became a draft\. Left out\.$')" 1
run="$(lock_wait 'echo "Verdict: FAIL" >"$BOX/verify/verdicts/$(cat "$BOX/head1").md"; git_in verify commit -qam fail; git_in verify pull -q --rebase; git_in verify push -q' 1)"
expect "a PR that lost its PASS during the lock wait is not tested" "$(head -n 1 <<<"$run")" "$untouched"
expect "a lost PASS is named" "$(said '^PR 1 no longer has a PASS at [0-9a-f]+\. Left out\.$')" 1
run="$(lock_wait 'land_elsewhere 1' 1 2)"
expect "with one of two merged during the wait the other still lands" "$(head -n 1 <<<"$run")" "rc=0 locks=free status head2 pending;tested file1 file2;status head2 success;merge 2;"
expect "only the PR still open is in the batch" "$(said '^Testing #2 on main\.$')" 1
run="$(lock_wait 'touch "$BOX/unreadable/1"' 1)"
expect "a PR GitHub cannot show after the wait is not tested or merged" "$(head -n 1 <<<"$run")" "$untouched"
expect "an unreadable PR is named" "$(said '^PR 1 cannot be checked, since GitHub cannot be read\. Left out until the next round\.$')" 1
run="$(lock_wait 'touch "$BOX/unreadable/1"' 1 2)"
expect "an unreadable PR does not hold back the other" "$(head -n 1 <<<"$run")" "$only_two"
run="$(lock_wait 'git_in run checkout -q --detach origin/main; echo 2 >"$BOX/run/.nvmrc"; git_in run commit -qam node; git_in run push -q origin HEAD:main; git_in run checkout -q main' 1)"
expect "the tests use the Node version of the main fetched after the lock" "$(sed -n 2p <<<"$run")" "node: node@2 "
run="$(lock_wait 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"; set_pr 2 ".draft = true"' --ready)"
expect "--ready goes on with a fresh list after a round with nothing left" "$(head -n 1 <<<"$run") $(said '^No open PRs are ready\.$')" "$untouched 1"
run="$(lock_wait 'touch "$BOX/unreadable/1" "$BOX/unreadable/2"' --ready)"
expect "--ready does not spin while GitHub cannot be read" "$(head -n 1 <<<"$run") $(said '^Nothing is left to merge\.$')" "$untouched 1"
run="$(lock_wait 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"; touch "$BOX/unreadable/2"' --ready)"
expect "--ready tries an unreadable PR again in the next round" "$(said 'PR 2 was already tested')" 0
run="$(lock_wait 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"' --dry-run --ready)"
expect "a dry --ready run stops after one round though a PR changed" "$(head -n 1 <<<"$run" | cut -d' ' -f1) $(said '^Dry run passed\. Would merge #2\.$') $(said 'already tested')" "rc=0 1 0"
during() { DURING1="$1" lock_wait : "${@:2}"; }
both_tested="status head1 pending;status head2 pending;tested file1 file2;"
rest_again="rc=0 locks=free ${both_tested}status head1 error;tested file2;status head2 success;merge 2;"
fail_elsewhere='command git clone -q "$BOX/verify-remote.git" "$BOX/reviewer"; echo "Verdict: FAIL" >"$BOX/reviewer/verdicts/$(cat "$BOX/head1").md"; git_in reviewer commit -qam fail; git_in reviewer push -q'

run="$(during 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"' 1)"
expect "a PR labelled needs-lead while it was tested is not merged" "$(head -n 1 <<<"$run")" "rc=0 locks=free status head1 pending;tested file1;status head1 error;"
run="$(during 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"' 1 2)"
expect "the rest of the batch is tested again without it" "$(head -n 1 <<<"$run")" "$rest_again"
run="$(during 'set_pr 1 ".draft = true"' 1 2)"
expect "a PR turned into a draft while tested is left out" "$(head -n 1 <<<"$run") $(said '^PR 1 became a draft\. Left out\.$')" "$rest_again 1"
run="$(during 'set_pr 1 ".head.sha = \"feedface\""' 1 2)"
expect "a PR whose head moved while tested is left out" "$(head -n 1 <<<"$run") $(said '^PR 1 has a new head\. Left out\.$')" "$rest_again 1"
run="$(during "$fail_elsewhere" 1 2)"
expect "a FAIL written by a reviewer while tested is pulled and obeyed" "$(head -n 1 <<<"$run") $(said '^PR 1 no longer has a PASS')" "$rest_again 1"
run="$(during 'touch "$BOX/unreadable/1"' 1 2)"
expect "a PR GitHub cannot show after the test is left out" "$(head -n 1 <<<"$run") $(said '^PR 1 cannot be checked')" "$rest_again 1"
run="$(during 'land_elsewhere 1' 1 2)"
expect "a PR merged elsewhere while tested gets no red status" "$(head -n 1 <<<"$run")" "rc=0 locks=free ${both_tested}status head1 success;tested file1 file2;status head2 success;merge 2;"
run="$(during 'set_pr 1 ".state = \"closed\""' 1 2)"
expect "a PR closed without merging while tested gets no green status" "$(head -n 1 <<<"$run")" "$rest_again"
run="$(during 'git -C "$BOX/verify" remote set-url origin "$BOX/gone.git"' 1)"
expect "nothing merges when the verdicts cannot be read after the test" "$(head -n 1 <<<"$run" | cut -d' ' -f3-)" "status head1 pending;tested file1;status head1 error;"
run="$(DURING2='set_pr 2 ".draft = true"' during 'set_pr 1 ".draft = true"' 1 2)"
expect "a batch that keeps losing PRs comes to an end" "$(head -n 1 <<<"$run")" "rc=0 locks=free ${both_tested}status head1 error;tested file2;status head2 error;"
run="$(during 'set_pr 1 ".draft = true"; set_pr 2 ".draft = true"' --ready)"
expect "--ready goes on after every PR changed while tested" "$(said '^No open PRs are ready\.$')" 1
run="$(during 'touch "$BOX/unreadable/1" "$BOX/unreadable/2"' --ready)"
expect "--ready does not spin when GitHub cannot be read after the test" "$(grep -o 'tested' <<<"$(head -n 1 <<<"$run")" | wc -l | tr -d ' ') $(said '^Looking for more ready PRs\.$')" "1 0"
run="$(during 'touch "$BOX/unreadable/1.once"' --ready)"
expect "--ready looks at a PR left out after the test again" "$(head -n 1 <<<"$run" | grep -c 'merge 1;') $(said 'PR 1 was already tested')" "1 0"

waits2='set_pr 2 ".labels = [{name: \"needs-lead\"}]"'
outcome() { sed -n '1p;3p' <<<"$run" | tr '\n' ' '; }
run="$(lock_wait 'touch "$BOX/ci_fails"' 1)"
expect "a failed install stops the run without a FAIL" "$(outcome)" "rc=70 locks=free status head1 pending;status head1 error; fails: 0 "
run="$(PRS=3 DURING2='touch "$BOX/ci_fails"' during 'set_pr 1 ".labels = [{name: \"needs-lead\"}]"' 1 2 3)"
expect "a failed install in the retest stops the round without a FAIL" "$(outcome)" "rc=70 locks=free status head1 pending;status head2 pending;status head3 pending;tested file1 file2 file3;status head1 error;tested file2 file3;status head2 error;status head3 error; fails: 0 "
expect "a failed install is named" "$(said '^The install failed, so this round stops\. No test failed\.$')" 1

above() { STACK=1 BEFORE="$1" lock_wait "${2:-:}" 2; }
first() { head -n 1 <<<"$run"; }
alone="status head2 pending;tested file1 file2;status head2 success;merge 2;"
waits='set_pr 1 ".labels = [{name: \"needs-lead\"}]"'
drafted='set_pr 1 ".draft = true"'
failed_below='echo "Verdict: FAIL" >"$BOX/verify/verdicts/$(cat "$BOX/head1").md"; git_in verify commit -qam fail; git_in verify push -q'

run="$(above :)"
expect "a PR built on another open PR that is not held merges" "$(first)" "rc=0 locks=free $alone"
run="$(above 'git_in verify rm -q "verdicts/$(cat "$BOX/head1").md"; git_in verify commit -qm none; git_in verify push -q')"
expect "a PR below with no verdict does not block" "$(first)" "rc=0 locks=free $alone"
run="$(above "$waits")"
expect "a PR built on one that waits for the lead is left out" "$(first) $(said '^PR 2 contains PR 1, which is labelled needs-lead\. Left out\.$')" "rc=1 locks=held  1"
run="$(above "$drafted")"
expect "a PR built on a draft is left out" "$(first) $(said '^PR 2 contains PR 1, which is a draft\. Left out\.$')" "rc=1 locks=held  1"
run="$(above "$failed_below")"
expect "a PR built on one with a FAIL is left out" "$(first) $(said '^PR 2 contains PR 1, which has a FAIL at [0-9a-f]+\. Left out\.$')" "rc=1 locks=held  1"
run="$(above 'touch "$BOX/unreadable/list"')"
expect "a PR is left out when the open PRs cannot be read" "$(first) $(said '^PR 2 cannot be checked, since the open PRs cannot be read')" "rc=1 locks=held  1"
run="$(above "$drafted; set_pr 1 \".head.sha = \\\"\$(git_in run rev-parse origin/main)\\\"\"")"
expect "a draft whose head is already on main blocks nothing" "$(first)" "rc=0 locks=free $alone"
run="$(above "$drafted; "'git_in run checkout -q main; git_in run merge -q --squash "$(cat "$BOX/head1")"; git_in run commit -qm squashed; git_in run push -q origin HEAD:main')"
expect "a draft whose changes are already on main blocks nothing" "$(first)" "rc=0 locks=free status head2 pending;tested file1 file2;status head2 success;merge 2;"
run="$(above : "$waits")"
expect "a hold put on the PR below during the lock wait counts" "$(first) $(said '^PR 2 contains PR 1')" "rc=0 locks=free  1"
run="$(STACK=1 during "$waits" 2)"
expect "a hold put on the PR below during the test counts" "$(first)" "rc=0 locks=free status head2 pending;tested file1 file2;status head2 error;"
run="$(STACK=1 during "$failed_below" 1 2)"
expect "a FAIL below during the test leaves out both" "$(first)" "rc=0 locks=free status head1 pending;status head2 pending;tested file1 file2;status head1 error;status head2 error;"
run="$(STACK=1 during 'touch "$BOX/unreadable/list"' 2)"
expect "nothing merges when the open PRs cannot be read after the test" "$(first)" "rc=0 locks=free status head2 pending;tested file1 file2;status head2 error;"
run="$(STACK=1 during "$waits" --ready)"
expect "--ready comes to an end with a PR held by the one below" "$(grep -o 'merge ' <<<"$(first)" | wc -l | tr -d ' ') $(said '^PR 2 contains PR 1')" "0 2"

run="$(IOS=1 lock_wait : --ready)"
expect "a late iPhone run holds its PR without a status and lets the other land" "$(first) $(said '^PR 1 is held: its iPhone run at [0-9a-f]+ is still running\.$')" "rc=1 locks=free status head2 pending;tested file2;status head2 success;merge 2; 2"
run="$(IOS=1 during 'touch "$BOX/ios_done"' --ready)"
expect "a late iPhone run is read again in the next round" "$(first)" "rc=0 locks=free status head2 pending;tested file2;status head2 success;merge 2;status head1 pending;tested file1 file2;status head1 success;merge 1;"

run="$(IOS=1 lock_wait : 1 2)"
expect "a running iPhone build holds up no other PR" "$(head -n 1 <<<"$run")" "rc=1 locks=free status head2 pending;tested file2;status head2 success;merge 2;"

run="$(during take_lock 1)"
expect "a run that lost the merge lock during the test merges nothing" "$(outcome)" "rc=71 locks=held status head1 pending;tested file1;status head1 error; fails: 0 "
run="$(AFTER_LOCK=take_lock lock_wait : 1)"
expect "a run that lost the merge lock does not test" "$(outcome)" "rc=71 locks=held status head1 pending;status head1 error; fails: 0 "
run="$(MERGING1=take_lock lock_wait : 1 2)"
expect "a merge lock lost between two merges stops before the next" "$(first)" "rc=71 locks=held status head1 pending;status head2 pending;tested file1 file2;status head1 success;merge 1;status head2 error;"
run="$(MERGING1=take_lock lock_wait : --ready)"
expect "--ready stops on a lost lock after a merge" "$(head -n 1 <<<"$run" | grep -c '^rc=71 ') $(said '^Looking for more ready PRs\.$')" "1 0"
run="$(MERGING1="$waits2" lock_wait : 1 2)"
expect "a hold put on a later PR while an earlier one merges counts" "$(first)" "rc=0 locks=free status head1 pending;status head2 pending;tested file1 file2;status head1 success;merge 1;status head2 error;"
run="$(MERGING1='echo "Verdict: FAIL" >"$BOX/verify/verdicts/$(cat "$BOX/head2").md"; git_in verify commit -qam fail; git_in verify push -q' lock_wait : 1 2)"
expect "a FAIL written for a later PR while an earlier one merges counts" "$(first) $(said '^PR 2 no longer has a PASS')" "rc=0 locks=free status head1 pending;status head2 pending;tested file1 file2;status head1 success;merge 1;status head2 error; 1"
run="$(PRS=3 MERGING1="$waits2" lock_wait : 1 2 3)"
expect "the PRs after a held one are tested again without it" "$(first)" "rc=0 locks=free status head1 pending;status head2 pending;status head3 pending;tested file1 file2 file3;status head1 success;merge 1;status head2 error;tested file1 file3;status head3 success;merge 3;"
run="$(during 'land_elsewhere 1; exit 1' 1)"
expect "a PR merged elsewhere during a failing test stays red" "$(outcome)" "rc=1 locks=free status head1 pending;tested file1;status head1 failure; fails: 1 "
expect "its status says it merged elsewhere" "$(said '^text failure Verdict PASS\. Merged elsewhere before this run failed$')" 1
expect "it raises one issue for a person" "$(said '^issue .*title=merged PR #1 fails its merge test') $(said 'labels\[\]=needs-lead') $(said '^comment 1 Verifier FAIL')" "1 1 1"
run="$(BEFORE='echo "[{\"number\": 40, \"title\": \"merged PR #1 fails its merge test\"}]" >"$BOX/issues.json"' during 'land_elsewhere 1; exit 1' 1)"
expect "an open issue gets a comment instead" "$(said '^issue ') $(said '^comment 40 PR #1 merged elsewhere')" "0 1"
run="$(during 'exit 1' 1)"
expect "a failing PR that is still open stays red" "$(outcome)" "rc=1 locks=free status head1 pending;tested file1;status head1 failure; fails: 1 "
expect "a failing PR that is still open raises no issue" "$(said '^issue ')" 0
run="$(during 'land_elsewhere 1; touch "$BOX/unreadable/1"; exit 1' 1)"
expect "a failing PR GitHub cannot show stays red" "$(outcome)" "rc=1 locks=free status head1 pending;tested file1;status head1 failure; fails: 1 "

run="$(during 'land_elsewhere 1; set_pr 1 ".head.sha = \"feedface\""; exit 1' 1)"
expect "a status claims a merge only for the head that was tested" "$(said '^text failure Verdict PASS\. Local CI did not pass$') $(said 'Merged elsewhere before')" "1 0"
expect "the issue names the tested head and the merged one" "$(said 'Head [0-9a-f]{40}, main [0-9a-f]+\. Merged head feedface\.')" 1
broken='touch "$BOX/e2e_fails"'
lost="rc=71 locks=held status head1 pending;status head2 pending;tested file1 file2;status head1 error;status head2 error; fails: 0 "
run="$(AFTER_LOCK="$broken" during take_lock 1 2)"
expect "a lock lost during a failing test writes no FAIL" "$(outcome)" "$lost"
run="$(AFTER_LOCK="$broken" RERUN1=take_lock lock_wait : 1 2)"
expect "a lock lost during the rerun writes no FAIL" "$(outcome)" "$lost"
run="$(AFTER_LOCK="$broken" RERUN2=take_lock lock_wait : 1 2)"
expect "a lock lost while blaming a PR writes no FAIL" "$(outcome | grep -o 'rc=71 .*fails: 0' | grep -c 'status head1 error;')" 1
merges() { head -n 1 <<<"$run" | grep -oE 'merge [0-9]+' | tr '\n' ' '; }
public() { grep -E '^(text|comment|issue) ' <<<"$run" | grep -cE 'holdout|walrus|q\.e2e'; }
judged() { echo "$(head -n 1 <<<"$run" | cut -d' ' -f1) merged[$(merges)] $(sed -n 3p <<<"$run") public=$(public)"; }
run="$(HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "a hidden check that fails twice and passes on main fails the PR" "$(judged)" "rc=1 merged[] fails: 1 public=0"
expect "its status says a check failed" "$(said '^text failure Verdict PASS\. A hidden check failed$')" 1
run="$(HIDDEN='[ -e ../../file2 ]' lock_wait : 1 2)"
expect "of two PRs the guilty one is blamed alone and the other merges" "$(judged) $(said '^status|^text failure')" "rc=1 merged[merge 1 ] fails: 1 public=0 1"
run="$(HIDDEN='[ -e ../../file1 ] && [ -e ../../file2 ]' lock_wait : 1 2)"
expect "of two PRs that only fail together the second fails" "$(judged)" "rc=1 merged[merge 1 ] fails: 1 public=0"
run="$(HIDDEN=true lock_wait : 1 2)"
expect "the same check fails beside an unrelated PR and does not block it" "$(judged)" "rc=1 merged[merge 2 ] fails: 1 public=0"
run="$(HIDDEN=true PRS=1 lock_wait : 1)"
expect "a new feature whose check fails on the PR and on main is a FAIL" "$(judged)" "rc=1 merged[] fails: 1 public=0"
expect "it is named in the private log" "$([ "$(said 'e2e/holdout/feat/q\.e2e\.ts .*purple walrus')" -gt 0 ] && echo named)" named
expect "and raised once, with no names" "$(said '^issue .*title=a check fails on main .*needs-lead') $(public)" "1 0"
run="$(HIDDEN=true BEFORE='echo "[{\"number\": 41, \"title\": \"a check fails on main\"}]" >"$BOX/issues.json"' PRS=1 lock_wait : 1)"
expect "an open issue is not raised again" "$(said '^issue |^comment 41')" 0
run="$(HIDDEN='case "$*" in *--shard=*) true ;; *) false ;; esac' PRS=1 lock_wait : 1)"
expect "a hidden check that passes on the rerun stays flaky" "$(judged) $(said '^issue ')" "rc=0 merged[merge 1 ] fails: 0 public=0 0"
once='case "$*" in *--shard=*) true ;; *) false ;; esac'
run="$(TOUCH=1 ONCE=1 HIDDEN="$once" PRS=1 lock_wait : 1)"
expect "a changed test that fails once gets no rerun excuse beside a hidden one" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(CRASH=1 ONCE=1 PRS=1 lock_wait : 1)"
expect "a crashed shard merges nothing when the other shard's failure passes again" "$(merges)" ""
run="$(CRASH=1 BROKEN=1 PRS=1 lock_wait : 1)"
expect "a crashed shard merges nothing when the other shard's failure repeats" "$(merges)" ""
run="$(CRASH=1 ONCE=1 lock_wait : 1 2)"
expect "a crashed shard merges no batch on a flake in the other" "$(merges)" ""
run="$(CRASH=1 ONCE=1 RERUN1='touch "$BOX/e2e_fails"' RERUN2='rm "$BOX/e2e_fails"' lock_wait : 1 2)"
expect "a crashed shard merges no batch when no PR fails the files alone" "$(merges)" ""
run="$(CRASH=once ONCE=1 lock_wait : 1 2)"
expect "a shard that crashes once costs another full run and then merges" "$(merges)" "merge 1 merge 2 "
run="$(case_limit=5 DURING1='/bin/sleep 30' lock_wait : 1)"
expect "a case that runs past its limit ends" "$(head -n 1 <<<"$run" | cut -d' ' -f1)" rc=142
stop='  1 interrupted\n  40 did not run\n  Testing stopped early after 5 maximum allowed failures.\n'
run="$(CUT="$stop" HIDDEN='[ -e ../../file2 ]' lock_wait : 1 2)"
expect "an early stop with an interrupted test still fails the guilty PR and merges the other" "$(judged)" "rc=1 merged[merge 1 ] fails: 1 public=0"
run="$(CUT="$stop" HIDDEN="$once" PRS=1 lock_wait : 1)"
expect "a run stopped early merges nothing when its failures pass again" "$(merges)" ""
run="$(CUT="$stop" BROKEN=1 PRS=1 lock_wait : 1)"
expect "a single PR stopped early on ordinary tests merges nothing" "$(merges)" ""
run="$(CUT="$stop" BROKEN=1 lock_wait : 1 2)"
expect "an early stop on ordinary tests splits the batch rather than rerunning files" "$(said '^Splitting the batch in half\.$')" 1
run="$(ONCE=1 SILENT=1 PRS=1 lock_wait : 1)"
expect "an empty rerun that exits well merges nothing" "$(merges)" ""
run="$(ONCE=1 SILENT=1 lock_wait : 1 2)"
expect "empty reruns merge no batch" "$(merges)" ""
run="$(ONCE=1 CUT='  12 did not run\n' PRS=1 lock_wait : 1)"
expect "a first run with tests that did not run merges nothing and fails nothing" "$(judged) $(said '^text error .*A test got no result')" "rc=1 merged[] fails: 0 public=0 1"
outer='  1 error was not a part of any test, see above for details\n'
run="$(ONCE=1 CUT="$outer" PRS=1 lock_wait : 1)"
expect "a first run with an error outside any test merges nothing" "$(judged)" "rc=1 merged[] fails: 0 public=0"
run="$(ONCE=1 CUT="$outer" lock_wait : 1 2)"
expect "a flaky batch with an error outside any test is not merged as it is" "$(said '^Splitting the batch in half\.$')" 1
run="$(GUILTY=1 CUT="$outer" lock_wait : 1 2)"
expect "an innocent PR beside a guilty one still merges after an error outside any test" "$(merges)" "merge 1 "
run="$(GUILTY=1 lock_wait : 1 2)"
expect "an innocent PR beside a guilty one still merges" "$(merges)" "merge 1 "
run="$(ONCE=1 SHARED=1 PRS=1 lock_wait : 1)"
expect "a failure in a helper file that was never run again merges nothing" "$(merges)" ""
run="$(BROKEN=1 PRS=1 lock_wait : 1)"
expect "a visible test that fails twice in an untouched file still merges after a full first run" "$(merges)" "merge 1 "
listed() { awk '/^Flaky, fix these:/ { on = 1; next } !/^  [0-9]+\) \[/ { on = 0 } on' <<<"$run" | grep -c "$1" || true; }
expect "and is listed for a flaky issue" "$(listed e2e/x.e2e.ts)" 1
run="$(BROKEN=1 HIDDEN='case "$*" in *--shard=*) true ;; *) false ;; esac' PRS=1 lock_wait : 1)"
expect "a hidden check never gets into that list" "$(listed holdout)" 0
alarmed() { said '^issue .*title=a visible test fails on main: e2e/x.e2e.ts -f body=It fails on main at [0-9a-f]'; }
run="$(BROKEN=1 PRS=1 lock_wait : 1)"
expect "a visible test that is red on main too is raised by its file" "$(merges)$(alarmed)" "merge 1 1"
run="$(MINE=1 PRS=1 lock_wait : 1)"
expect "one that passes on main is not" "$(merges)$(alarmed)" "merge 1 0"
run="$(BROKEN=1 PRS=1 BEFORE='echo "[{\"number\": 41, \"title\": \"a visible test fails on main: e2e/x.e2e.ts\"}]" >"$BOX/issues.json"' lock_wait : 1)"
expect "and one open issue for the file stops another, whatever main it was raised on" "$(merges)$(said '^issue .*title=a visible test fails on main')" "merge 1 0"
run="$(BROKEN=1 HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "it is raised beside a hidden failure too, apart from the hidden alarm" "$(alarmed) $(said '^issue .*title=a check fails on main ') $(public)" "1 0 0"
run="$(BROKEN=1 lock_wait : 1 2)"
expect "a batch raises it once" "$(alarmed)" 1
run="$(BROKEN=1 lock_wait : 1 2)"
expect "a batch merges when every PR of it fails such a test" "$(judged) $(listed e2e/x.e2e.ts)" "rc=0 merged[merge 1 merge 2 ] fails: 0 public=0 1"
run="$(TOUCH=1 BROKEN=1 lock_wait : 1 2)"
expect "only the PR that changes the failing file is judged for it" "$(judged) $(listed e2e/x.e2e.ts)" "rc=1 merged[merge 2 ] fails: 1 public=0 1"
run="$(CUT_ALONE="$outer" BROKEN=1 lock_wait : 1 2)"
expect "a test is not excused by runs that did not finish" "$(merges)$(listed e2e/x.e2e.ts)" "0"
run="$(PAIR=1 lock_wait : 1 2)"
expect "a PR that fails a test the other passed is blamed, whatever that one fails" "$(judged)" "rc=1 merged[] fails: 2 public=0"
run="$(DIES=1 BROKEN=1 lock_wait : 1 2)"
expect "a test is not excused when another PR's run died" "$(merges)" ""
run="$(OTHER=1 GUILTY=1 lock_wait : 1 2)"
expect "failing another test of the file excuses nobody" "$(merges)" ""
run="$(CUT_ALONE='  1 interrupted\n' BROKEN=1 lock_wait : 1 2)"
expect "an interrupted run excuses nothing" "$(merges)" ""
run="$(TRIO=1 PRS=3 lock_wait : 1 2 3)"
expect "the PRs left after a blame are tested together again when one skipped a file" "$(said '^Testing #1 #2 on main\.$')" 1
run="$(HIDDEN='[ -e ../../file1 ] || exit 1' PRS=1 lock_wait : 1)"
expect "a new check that cannot load on main still fails its PR" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(HIDDEN='[ -e ../../file2 ] || { [ -e ../../file1 ] || exit 1; false; }' lock_wait : 1 2)"
expect "when main cannot be tested a check the PR does not own fails nothing" "$(judged) $(said '^status head2 error|^text error .*Could not compare with main')" "rc=1 merged[merge 1 ] fails: 0 public=0 1"
expect "a run that could not be judged is raised for a person" "$(said '^issue .*title=a merge run could not be judged .*needs-lead')" 1
run="$(HIDDEN='if [ ! -e ../../file1 ]; then exit 1; elif [ -e ../../file2 ]; then true; else false; fi' lock_wait : 1 2)"
expect "a neighbour is not held by a check that cannot load without its owner" "$(judged)" "rc=1 merged[merge 1 ] fails: 1 public=0"

run="$(FLAKE=1 HIDDEN='[ -e ../../file1 ]' lock_wait : 1 2)"
expect "a visible flake beside a hidden failure does not hide the guilty PR" "$(judged)" "rc=1 merged[merge 2 ] fails: 1 public=0"
expect "the flake is not blamed on the other PR" "$(said '^text failure Verdict PASS\. A hidden check failed$') $(said '^comment 2 ')" "1 0"

run="$(BROKEN=1 HIDDEN='[ -e ../../file1 ]' lock_wait : 1 2)"
expect "a visible check broken on main fails no PR beside a guilty one" "$(judged)" "rc=1 merged[merge 2 ] fails: 1 public=0"
run="$(HIDDEN=true HIDDEN_FILE=suite.ts lock_wait : 1 2)"
expect "a hidden check from a shared file that fails on main does not block an unrelated PR" "$(judged)" "rc=1 merged[merge 2 ] fails: 1 public=0"
run="$(SHARED=1 HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "a visible check from a shared file does not hide a hidden failure" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(HIDDEN='[ -e ../../file1 ]' HIDDEN_FILE=suite.ts PRS=1 lock_wait : 1)"
expect "a hidden check from a shared file that the PR breaks fails it" "$(judged)" "rc=1 merged[] fails: 1 public=0"

judged_logs() (
  set -uo pipefail
  eval "$(sed -n '/^batch_features()/p; /^run_features()/p; /^named_checks()/p; /^changed_ids()/,/^}/p; /^e2e_ids()/,/^}/p; /^e2e_named()/,/^}/p; /^finished()/,/^}/p; /^shards_finished()/p; /^skipped_some()/p; /^stopped_early()/p; /^ran_all()/p; /^visible_files()/p; /^judge_hidden()/,/^}/p' "$here/merge-pr.sh")"
  logbase="$tmp/judge" dry=true
  rm -f "$logbase".*
  one='  1 failed\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:1:1 \xe2\x80\xba a\n'
  two='  2 failed\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:1:1 \xe2\x80\xba a\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:2:1 \xe2\x80\xba b\n'
  put() { case "$1" in @*) cat "$here/fixtures/merge-pr/${1#@}.log" ;; *) printf "$1" ;; esac; }
  put "${1:-$one}" >"$logbase.e2e.log"
  put "${1:-$one}" >"$logbase.e2e1.log"
  put "${2:-  3 passed\n}" >"$logbase.e2e2.log"
  [ -z "${4:-}" ] || : >"$logbase.timeout"
  rerun="${3:-$one}"
  run_e2e_limited() { put "$rerun" >"$1"; finished "$1"; }
  main="${5:-  1 passed\n}"
  run_on_main() { put "$main" >"$1"; finished "$1"; }
  old_failure() { :; }
  batch_touches() { return 1; }
  judge_hidden e2e/holdout >/dev/null
  echo $?
)
one='  1 failed\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:1:1 \xe2\x80\xba a\n'
two='  2 failed\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:1:1 \xe2\x80\xba a\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:2:1 \xe2\x80\xba b\n'
expect "a failure that repeats and passes on main is new" "$(judged_logs)" 1
expect "a run past its time limit is not judged" "$(judged_logs '' '' '' late)" 2
expect "a run with a shard that never finished is not judged" "$(judged_logs '' 'Error: Timed out waiting from config.webServer.\n')" 2
expect "a rerun that skipped a failed check is not judged" "$(judged_logs "$two" '' "$one  1 did not run\n")" 2
expect "a serial failure that repeats is still judged" "$(judged_logs '' '' "$one  2 did not run\n")" 1
expect "the word interrupted inside an error does not stop judging" "$(judged_logs "$one    page.goto: Navigation is interrupted by another\n")" 1
cut='  Testing stopped early after 5 maximum allowed failures.\n'
expect "an outdated failure that keeps others from running merges nothing" "$(judged_logs '' '' "$one  1 did not run\n" '' "$one  1 did not run\n")" 2
expect "a run stopped early is judged and a new failure fails" "$(judged_logs "$one$cut")" 1
expect "a run stopped early with only old failures is not judged" "$(judged_logs "$one$cut" '' '' '' "$one")" 2
expect "an old failure whose line moved stays old" "$(judged_logs '' '' '' '' "${one/:1:1/:9:1}")" 0
five='  5 failed\n    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:1:1 \xe2\x80\xba a\n'
for n in 2 3 4 5; do five="$five    [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:$n:1 \xe2\x80\xba t$n\n"; done
pass='  9 passed\n'
expect "a run stopped early whose failures all pass again merges nothing" "$(judged_logs "$five  40 did not run\n$cut" '' "$pass")" 2
expect "the early stop alone is enough to merge nothing" "$(judged_logs "$one$cut" '' "$pass")" 2
expect "tests that did not run keep a passing rerun from merging" "$(judged_logs "$one  40 did not run\n" '' "$pass")" 2
expect "a colored count of tests that did not run counts too" "$(judged_logs "$one\033[33m  40 did not run\033[39m\n" '' "$pass")" 2
expect "tests that did not run keep old failures from merging" "$(judged_logs "$one  40 did not run\n" '' '' '' "$one")" 2
outside='  1 error was not a part of any test, see above for details\n'
expect "an error outside any test keeps a passing rerun from merging" "$(judged_logs "$one$outside" '' "$pass")" 2
named='  \xe2\x9c\x93  1 [chromium] \xe2\x80\xba e2e/holdout/f/q.e2e.ts:9:1 \xe2\x80\xba a (retry #1) (1.2s)\n'
expect "a check missing from a rerun with an error outside any test is not passed" "$(judged_logs "$two" '' "$one$outside" '' "$one")" 2
expect "a new failure that repeats still fails beside a check the rerun does not name" "$(judged_logs "$two" '' "$one$outside")" 1
expect "an error outside any test in the rerun keeps its passes from merging" "$(judged_logs '' '' "$named$pass$outside")" 2
expect "a check the rerun does not name has not passed" "$(judged_logs '' '' "$pass")" 2
expect "a check the rerun skipped has not passed" "$(judged_logs "$two" '' "$one  1 skipped\n" '' "$one")" 2
expect "a check the rerun names as passed has passed" "$(judged_logs '' '' "$named$pass")" 0
expect "a real early stop with an interrupted test still fails what repeats and passes on main" "$(judged_logs @stopped '' @rerun-five '' @rerun-passed)" 1
expect "a real early stop with only old failures is not judged" "$(judged_logs @stopped '' @rerun-five '' @rerun-five)" 2
expect "a real early stop whose failures are not rerun is not judged" "$(judged_logs @stopped '' @rerun-passed)" 2
expect "a real failure that passes again by name is judged clean" "$(judged_logs @failed '' @rerun-passed)" 0
expect "a real failure that repeats and passes on main fails" "$(judged_logs @failed '' @rerun-failed '' @rerun-passed)" 1
expect "a real failure that repeats and fails on main is old" "$(judged_logs @failed '' @rerun-failed '' @rerun-failed)" 0
expect "a real crashed shard is not judged" "$(judged_logs @failed @crashed)" 2
expect "an empty shard log is not judged" "$(judged_logs @failed ' ')" 2
expect "a real run past Playwright's own time limit is not judged by a passing rerun" "$(judged_logs @timed-out '' @rerun-passed)" 2
expect "a real rerun that crashed is not judged" "$(judged_logs @failed '' @crashed)" 2
expect "a real rerun past Playwright's own time limit beside an old failure is not judged" "$(judged_logs @failed '' @timed-out '' @timed-out)" 2
expect "a failure that repeats is not failed blind when main crashed" "$(judged_logs '' '' '' '' @crashed)" 2
expect "an interrupted test without an early stop is not judged" "$(judged_logs "$one  1 interrupted\n")" 2
limited() (
  set -uo pipefail
  eval "$(sed -n '/^finished()/,/^}/p; /^stopped_early()/p; /^run_e2e_limited()/,/^}/p' "$here/merge-pr.sh")"
  work="$tmp/limited" stage_limit=1 stage_pid="" watchdog_pid=""
  mkdir -p "$work-e2e/apps/web"
  lock_or_stop() { :; }
  npx() { cat "$here/fixtures/merge-pr/rerun-passed.log"; command sleep 5; }
  run_e2e_limited "$tmp/limited.log" 2>/dev/null
  echo $?
)
expect "a rerun past the lane's time limit is no result" "$(limited)" 1
swallowed() (
  set -uo pipefail
  eval "$(sed -n '/^finished()/,/^}/p; /^stopped_early()/p; /^run_e2e_limited()/,/^}/p' "$here/merge-pr.sh")"
  work="$tmp/swallowed" stage_limit=1 stage_pid="" watchdog_pid=""
  mkdir -p "$work-e2e/apps/web"
  lock_or_stop() { :; }
  npx() { command sleep 1; echo '  1 passed (1s)'; }
  perl() { case "$2" in 'sleep shift;'*) trap '' TERM; exec /bin/sleep 60 ;; *) command perl "$@" ;; esac; }
  run_e2e_limited "$tmp/swallowed.log" >/dev/null
)
started=$SECONDS
swallowed 2>&1 | cat >/dev/null
expect "a time limit watch that misses its stop does not hold the output" "$([ $((SECONDS - started)) -lt 40 ] && echo free || echo held)" free
expect "every time limit watch is stopped with a signal it cannot miss" "$(grep -c 'kill "\$watchdog_pid"' "$here/merge-pr.sh")" 0
expect "an empty rerun log is not judged" "$(judged_logs @failed '' ' ')" 2
owed_after() (
  set -euo pipefail
  eval "$(sed -n '/^e2e_named()/,/^}/p; /^owed()/,/^}/p' "$here/merge-pr.sh")"
  work="$tmp/owed-$1"
  git init -q "$work" && mkdir -p "$work/apps/web/e2e"
  echo batch >"$work/apps/web/e2e/x.e2e.ts"
  git -C "$work" add -A && git -C "$work" -c user.name=t -c user.email=t@t commit -qm batch
  batch="$(git -C "$work" rev-parse HEAD)"
  [ "$1" = same ] || { echo alone >"$work/apps/web/e2e/x.e2e.ts" && git -C "$work" -c user.name=t -c user.email=t@t commit -qam alone; }
  : >"$tmp/owed.log"
  [ "$1" = silent ] || printf '  \xe2\x9c\x93  1 [chromium] \xe2\x80\xba e2e/x.e2e.ts:1:1 \xe2\x80\xba old (1ms)\n' >"$tmp/owed.log"
  printf '[chromium] \xe2\x80\xba e2e/x.e2e.ts \xe2\x80\xba added\n' | owed "$batch" "$tmp/owed.log" | grep -c . || true
)
expect "a PR is not asked for a test that another PR added" "$(owed_after other)" 0
expect "a PR with the batch's file answers for every test in it" "$(owed_after same)" 1
expect "a run that names nothing answers for nothing" "$(owed_after silent)" 1
rerun_list() (
  set -euo pipefail
  eval "$(sed -n '/^importers()/,/^}/p; /^failed_files()/,/^}/p' "$here/merge-pr.sh")"
  work="$tmp/suites"
  mkdir -p "$work/apps/web/e2e"
  : >"$work/apps/web/e2e/aSuite.ts"
  echo 'import { a } from "./aSuite.ts";' >"$work/apps/web/e2e/bSuite.ts"
  echo 'import { a } from "./aSuite.ts";' >"$work/apps/web/e2e/phone.e2e.ts"
  echo 'import { b } from "./bSuite";' >"$work/apps/web/e2e/wide.e2e.ts"
  { printf '  %s failed\n' "$#"; printf '    [chromium] \xe2\x80\xba e2e/%s:1:1 \xe2\x80\xba t\n' "$@"; } >"$tmp/suites.log"
  failed_files "$tmp/suites.log" | tr '\n' ' '
)
expect "a failed suite test reruns every file that runs its suite" "$(rerun_list aSuite.ts y.e2e.ts)" "e2e/aSuite.ts e2e/bSuite.ts e2e/phone.e2e.ts e2e/wide.e2e.ts e2e/y.e2e.ts "
expect "only suite failures leave no files to rerun, as before" "$(rerun_list aSuite.ts)" ""
placed() (
  eval "$(sed -n '/^batch_features()/p; /^run_features()/p; /^hidden_features()/p; /^add_holdouts()/,/^}/p' "$here/merge-pr.sh")"
  work="$tmp/placed" kept=(0) features=("own") carried="other"
  holdout_dir() { echo "$tmp/placed-src"; }
  mkdir -p "$tmp/placed-src" && : >"$tmp/placed-src/q.e2e.ts"
  place_unit() { echo "$1 $2"; }
  leave_out_unloadable() { :; }
  shift_years() { echo "${1#"$work-e2e"/}" >>"$tmp/shifted"; }
  add_holdouts | grep -v Running | tr '\n' ' '
  ls "$tmp/placed-e2e/apps/web/e2e/holdout" | tr '\n' ' '
)
expect "a carried feature brings its e2e checks and no unit checks" "$(placed)" "own core own api other own "
expect "the years of every copied check are shifted" "$(sort -u "$tmp/shifted" | tr '\n' ' ')" "apps/web/e2e/holdout/other apps/web/e2e/holdout/own "

run="$(GITHUB_RUN=green BEFORE='touch "$BOX/e2e_fails"' PRS=1 lock_wait : 1)"
expect "a check that fails twice in an untouched file merges on a green GitHub run" "$(merges)" "merge 1 "
for state in red missing; do
  run="$(GITHUB_RUN=$state BEFORE='touch "$BOX/e2e_fails"' PRS=1 lock_wait : 1)"
  expect "and is held on a $state GitHub run" "$(head -n 1 <<<"$run" | cut -d' ' -f1) $(merges)$(said '^PR 1 is held: its cloud run') $(said '^Testing ')" "rc=1 1 0"
done

short='perl -pi -e "s/^stage_limit=1800\$/stage_limit=20/" "$BOX/run/scripts/merge-pr.sh" && touch "$BOX/e2e_fails"'
hang='/bin/sleep 90'
unfinished() { echo "$(head -n 1 <<<"$run" | cut -d' ' -f1) merged[$(merges)] $(sed -n 3p <<<"$run") $(said '^text error .*The check did not finish')"; }
run="$(BEFORE="$short" DURING1="$hang" PRS=1 lock_wait : 1)"
expect "a run whose check did not finish does not merge on a flaky failure" "$(unfinished)" "rc=1 merged[] fails: 0 1"
run="$(BEFORE="$short" DURING1="$hang" RERUN1='rm "$BOX/e2e_fails"' PRS=1 lock_wait : 1)"
expect "nor after a rerun that passes" "$(unfinished)" "rc=1 merged[] fails: 0 1"
run="$(BEFORE="$short" DURING1="$hang" RERUN2='rm "$BOX/e2e_fails"' lock_wait : 1 2)"
expect "nor does a batch that no PR fails alone" "$(head -n 1 <<<"$run" | cut -d' ' -f1) merged[$(merges)] $(sed -n 3p <<<"$run")" "rc=1 merged[] fails: 0"

run="$(REVIEWED=1 HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "the checks a reviewer ran on the head run, with no label" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(REVIEWED='1 2' HIDDEN=false lock_wait : 1 2)"
expect "a feature two PRs share runs once for the batch" "$(merges)$(said '^Running holdout tests for feat\.$')" "merge 1 merge 2 1"
run="$(REVIEWED=1 HIDDEN=true PRS=1 lock_wait : 1)"
expect "a reviewer's check that fails on main too holds nobody" "$(judged)" "rc=0 merged[merge 1 ] fails: 0 public=0"
run="$(REVIEWED=1 HIDDEN='exit 1' PRS=1 lock_wait : 1)"
expect "a reviewer's check that cannot load on main either fails nobody" "$(judged)" "rc=1 merged[] fails: 0 public=0"
run="$(REVIEWED=1 HIDDEN='[ ! -e ../../file1 ] || exit 1' PRS=1 lock_wait : 1)"
expect "one that only the PR cannot load fails it" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(REVIEWED=1 REVIEWED_AS=vanished HIDDEN=true PRS=1 lock_wait : 1)"
expect "a reviewed name with no checks is left out without a word" "$(merges)$(said 'vanished')" "merge 1 0"

once='case "$*" in *--shard=*) true ;; *) false ;; esac'
run="$(ALLFAIL=1 HIDDEN="$once" PRS=1 lock_wait : 1)"
expect "a part with only failures does not read the next part's lines as failures" "$(judged)" "rc=0 merged[merge 1 ] fails: 0 public=0"

run="$(EMPTY=1 HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "a part with no test counts as finished" "$(judged)" "rc=1 merged[] fails: 1 public=0"
run="$(SKIPS=1 HIDDEN='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "so does a part that only skips" "$(judged)" "rc=1 merged[] fails: 1 public=0"

run="$(REVIEWED=1 HIDDEN=false NOLOAD=true lock_wait : 1 2)"
expect "a file main cannot load is left out, its reviewer's PR waits and the other merges" "$(judged)" "rc=1 merged[merge 2 ] fails: 0 public=0"
expect "it is named in the log" "$([ "$(said '^Left out, cannot load on main: e2e/holdout/feat/q\.e2e\.ts$')" -gt 0 ] && echo named)" named
expect "and raised once, with no names" "$(said '^issue .*title=a hidden check cannot load on main ') $(public)" "1 0"
expect "the copy of main is removed" "$(said '^left: 0$')" 1
run="$(REVIEWED=1 HIDDEN=false NOLOAD='[ -e ../../file1 ]' PRS=1 lock_wait : 1)"
expect "a file only the PR cannot load is that PR's failure" "$(judged) $(said '^Left out, cannot load')" "rc=1 merged[] fails: 1 public=0 0"
run="$(REVIEWED='1 2' HIDDEN=false NOLOAD='[ -e ../../file1 ]' lock_wait : 1 2)"
expect "in a batch only the PR that broke the load fails" "$(judged) $(said '^Left out, cannot load')" "rc=1 merged[merge 2 ] fails: 1 public=0 0"

run="$(HIDDEN='! grep -q shifted e2e/holdout/feat/q.e2e.ts' PRS=1 lock_wait : 1)"
expect "a hidden check runs with its years shifted" "$(judged)" "rc=0 merged[merge 1 ] fails: 0 public=0"
run="$(NOYEAR=1 HIDDEN=false PRS=1 lock_wait : 1)"
expect "the lane stops when the year cannot be read" "$(judged) $(said '^Could not set the demo year in the hidden checks, so this round stops')" "rc=70 merged[] fails: 0 public=0 1"
for broken in 'rm "$box/verify/demo-year.sh"' 'echo "(" >>"$box/verify/demo-year.sh"'; do
  run="$(YEARFILE="$broken" HIDDEN=false PRS=1 lock_wait : 1)"
  expect "so it does when the year script is missing or broken" "$(judged) $(said '^Could not set the demo year in the hidden checks, so this round stops')" "rc=70 merged[] fails: 0 public=0 1"
done

long_status() (
  eval "$(sed -n '/^status()/p' "$here/merge-pr.sh")"
  gh() { local arg; for arg in "$@"; do case "$arg" in description=*) arg="${arg#description=}"; echo "${#arg}" >"$tmp/length" ;; esac; done; }
  verdict_note() { echo "Verdict PASS. "; }
  status h1 failure "$(printf '%0200d' 0)"
  cat "$tmp/length"
)
expect "a status text stays within GitHub's limit" "$(long_status)" 140

dead_beat() {
  {
    echo 'set -euo pipefail; stage_pid="" watchdog_pid="" work="" pending=" " logmain=x holding_lock=true holding_remote=true remote_lock_ttl=600'
    sed -n '/^lock_file()/p; /^write_remote_lock()/,/^}/p; /^refresh_remote_lock()/,/^}/p; /^release_remote_lock()/,/^}/p; /^cleanup()/,/^}/p' "$here/merge-pr.sh"
    echo "lock=$tmp/local.lock verify_dir=$tmp/a merge_id=a"
    echo 'mkdir -p "$lock"; true & heartbeat_pid=$!; wait; trap cleanup EXIT'
    echo "${1:-}"
  } >"$tmp/dead.sh"
  bash "$tmp/dead.sh" >/dev/null 2>&1
  echo "rc=$? local=$([ -e "$tmp/local.lock" ] && echo held || echo free) remote=$(remote_has)"
}
seed_lock "$(date +%s) a"
expect "an ended heartbeat does not keep the locks held" "$(dead_beat)" "rc=0 local=free remote=none"
seed_lock "$(date +%s) b"
expect "an ended heartbeat leaves another lane's lock alone" "$(dead_beat)" "rc=0 local=free remote=b"
seed_lock "$(date +%s) b"
expect "a refresh never takes back a lock another lane holds" "$(dead_beat refresh_remote_lock)" "rc=0 local=free remote=b"
seed_lock "$(date +%s) a"
printf '#!/bin/sh\nexit 1\n' >"$tmp/lock.git/hooks/pre-receive" && chmod +x "$tmp/lock.git/hooks/pre-receive"
expect "a refused unlock still frees the local lock" "$(dead_beat)" "rc=0 local=free remote=a"
expect "a refused unlock leaves no unpushed commit behind" "$(command git -C "$tmp/a" rev-list --count origin/main..HEAD)" 0
rm -f "$tmp/lock.git/hooks/pre-receive"
command git -C "$tmp/a" pull -q --rebase
seed_lock "$(date +%s) a"
printf '#!/bin/sh\n[ -e refused ] || { touch refused; exit 1; }\n' >"$tmp/lock.git/hooks/pre-receive" && chmod +x "$tmp/lock.git/hooks/pre-receive"
expect "an unlock refused once is tried again" "$(dead_beat)" "rc=0 local=free remote=none"
rm -f "$tmp/lock.git/hooks/pre-receive"
exit $fails
