#!/usr/bin/env bash
# shellcheck disable=SC2034
set -o pipefail
for name in $(compgen -e | grep -E '^(MERGE_|CLOUD_|VERIFY_DIR$)'); do unset "$name"; done
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/cloud-run.sh
. "$here/cloud-run.sh"
from_merge() { local f; for f in "$@"; do eval "$(sed -n "/^$f()/,/^}/p" "$here/merge-pr.sh")"; done; }
from_merge is_gate_file held_by_github hold_for_cloud stage cloud_stage cloud_mode cloud_off only_hidden_failed shadow_record ran_out out_of_time land fail_alone fails_them_too reviewed_only batch_features load_now took part failed_tests audit_evidence audits_without_evidence
eval "$(sed -n '/^has_holdouts()/p; /^flaky_list()/p; /^among()/p; /^checks_finished()/p; /^importers()/,/^}/p; /^failed_files()/,/^}/p; /^skip()/p; /^run_features()/p' "$here/merge-pr.sh")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fails=0
expect() { [ "$2" = "$3" ] && echo "ok $1" || { echo "FAIL $1: got '$2', want '$3'"; fails=1; }; }

good=$'check|completed|success|abc\ne2e (1)|completed|success|abc\ne2e (2)|completed|success|abc\ne2e (3)|completed|success|abc\ne2e (4)|completed|success|abc'
change() { sed "s/^e2e (4)|completed|success|abc\$/$1/" <<<"$good"; }
skipped="$(change 'e2e (4)|completed|skipped|abc')"
neutral="$(change 'e2e (4)|completed|neutral|abc')"
cancelled="$(change 'e2e (4)|completed|cancelled|abc')"
other_sha="$(change 'e2e (4)|completed|success|def')"
missing_job="$(grep -v '(4)' <<<"$good")"
sixth="$good"$'\ne2e (5)|completed|success|abc'
red="$(change 'e2e (4)|completed|failure|abc')"
open="$(change 'e2e (4)|in_progress|null|abc')"
judge() { judge_jobs abc <<<"$1"; }
expect "five green jobs on this commit pass" "$(judge "$good")" pass
expect "a skipped job is not a pass" "$(judge "$skipped")" incomplete
expect "a neutral job is not a pass" "$(judge "$neutral")" incomplete
expect "a cancelled job is not a pass" "$(judge "$cancelled")" incomplete
expect "a job on another commit is not a pass" "$(judge "$other_sha")" incomplete
expect "a missing job is not a pass" "$(judge "$missing_job")" incomplete
expect "an unknown sixth job is not a pass" "$(judge "$sixth")" incomplete
expect "no jobs yet is still running" "$(judge "")" running
expect "an open job is still running" "$(judge "$open")" running
expect "a failed job is red and named" "$(judge "$red")" "red e2e (4)"
workflow="$here/../.github/workflows/ci.yml"
shards="$(sed -nE 's/^ +shard: \[(.*)\]$/\1/p' "$workflow" | tr -d ' ' | tr ',' '\n' | sed 's/.*/e2e (&)/')"
expect "the five jobs are the ones ci.yml runs" "$(printf 'check\n%s\n' "$shards")" "$(printf '%s\n' "${cloud_jobs[@]}")"
expect "ci.yml has no other job" "$(sed -n '/^jobs:/,$p' "$workflow" | grep -E '^  [a-z0-9_-]+:$' | tr -d ' :' | tr '\n' ' ')" "check e2e "

ios_good=$'touched|completed|success|abc\nbuild|completed|success|abc\nreport|completed|skipped|abc'
judge_ios() { judge_jobs abc ios.yml <<<"$1"; }
expect "both iPhone jobs green is a pass" "$(judge_ios "$ios_good")" pass
expect "a failed iPhone build is red and named" "$(judge_ios "${ios_good/build|completed|success/build|completed|failure}")" "red build"
expect "a skipped iPhone build is not a pass" "$(judge_ios "${ios_good/build|completed|success/build|completed|skipped}")" incomplete
expect "an iPhone build GitHub has not listed yet is still running" "$(judge_ios "$(grep -v '^build' <<<"$ios_good")") $(judge_ios "$(head -1 <<<"$ios_good")")" "running running"
expect "an iPhone run on another commit is not a pass" "$(judge_ios "${ios_good//abc/def}")" incomplete
expect "the five web jobs are not an iPhone pass" "$(judge_ios "$good")" incomplete
expect "the iPhone jobs are the ones ios.yml runs, and its report never counts" "$(sed -n '/^jobs:/,$p' "$here/../.github/workflows/ios.yml" | grep -E '^  [a-z0-9_-]+:$' | tr -d ' :' | tr '\n' ' ')" "${ios_jobs[*]} report "
ios_touch() { printf '%s\n' "$@" | touches_ios && echo yes || echo no; }
expect "the app, the bridge and the views need the iPhone run" "$(ios_touch docs/a.md apps/ios/x.swift) $(ios_touch packages/bridge/src/a.ts) $(ios_touch packages/views/package.json)" "yes yes yes"
expect "core, web and docs do not wait for it" "$(ios_touch packages/core/src/a.ts apps/web/src/b.tsx docs/ios.md)" no

safe() { printf '%s\n' "$@" | cloud_safe_files && echo cloud || echo local; }
expect "source, tests, migrations and docs may use GitHub" "$(safe packages/core/src/a.ts apps/web/src/b.tsx apps/web/e2e/c.e2e.ts apps/api/migrations/0123_x.sql apps/ios/Finances/App.swift docs/decisions/d.md)" cloud
expect "tests and test data for one part of the API may use GitHub" "$(safe apps/api/test/arch/a.test.ts apps/api/test/mcp/b.ts apps/api/test/plaid/c.ts apps/api/test/sync/d.ts apps/api/test/changes/e.ts)" cloud
for f in .github/workflows/ci.yml scripts/merge-pr.sh package.json package-lock.json apps/web/package.json .nvmrc biome.json tsconfig.json apps/web/vite.config.ts apps/web/playwright.config.ts apps/web/e2e/playwright.config.ts apps/api/wrangler.jsonc apps/api/test/d1.ts apps/api/test/cloudflare-workers.ts apps/api/test/budgets/a.json apps/api/test/workers/smoke.sh apps/api/test/plaid/run.sh apps/web/bundle-baseline.json docs/lanes/fixer.md packages/core/src/package.json; do
  expect "$f runs here" "$(safe packages/core/src/a.ts "$f")" local
done
for f in plugin.ts closure.ts; do
  expect "the build step boot/$f runs here" "$(safe "apps/web/src/boot/$f")" local
done
expect "an empty change runs here" "$(printf '' | cloud_safe_files && echo cloud || echo local)" local
expect "the first 20 batches audit every fourth, then every tenth" "$(for n in $(seq 0 39); do ! audit_due "$n" || printf '%s ' "$n"; done)" "3 7 11 15 19 29 39 "

api_jobs="$good" run_id=7
gh() {
  case "$*" in
    *workflows/*.yml/runs*) echo "$run_id" ;;
    *"/jobs?"*) printf '%s\n' "$api_jobs" ;;
    *) echo "$*" >>"$tmp/gh" ;;
  esac
}
CLOUD_POLL=0.1
status() { echo "status $2 $3" >>"$tmp/gh"; }
cloud_failed_tests() { echo "[chromium] a.e2e.ts:1:1 > it works"; }
cloud_flaky_tests() { :; }
dry=false failed_prs="" verify_dir="$tmp/held"
held() { : >"$tmp/gh"; SECONDS=0; hold_for_cloud 12 abc 1 >"$tmp/note" 2>"$tmp/err" && echo held || echo free; }
expect "a green cloud run frees the PR" "$(held)" free
api_jobs="$red"
expect "a red cloud run holds the PR" "$(held)" held
expect "the hold names the failing job and test" "$(grep -c 'failed in e2e (4): \[chromium\] a.e2e.ts' "$tmp/err")" 1
expect "the hold is posted on the PR" "$(grep -c 'body=Held at abc: ' "$tmp/gh")" 1
api_jobs="$skipped"
expect "an incomplete cloud run holds the PR" "$(held)" held
run_id=""
expect "a missing cloud run holds the PR" "$(held)" held
expect "the hold says how to start one" "$(grep -c 'close and reopen the PR' "$tmp/err")" 1
run_id=""
expect "several PRs with no run at all mean GitHub is down" "$(cloud_outage a b && echo down || echo up)" down
expect "one PR with no run is only that PR" "$(cloud_outage a && echo down || echo up)" up
run_id=7
expect "a run on any PR means GitHub is up" "$(cloud_outage a b && echo down || echo up)" up
mkdir -p "$verify_dir/shadow" && : >"$verify_dir/shadow/off"
api_jobs="$red"
expect "shadow/off turns the hold into a warning" "$(held)" free
rm "$verify_dir/shadow/off"
cloud_run_id_real="$(declare -f cloud_run_id)"
cloud_run_id() { return 1; }
expect "runs that cannot be read hold nothing, the full run decides" "$(held)" free
eval "$cloud_run_id_real"
run_id=7 api_jobs="$open"
expect "a run still open holds the PR for this round" "$(held)" held
expect "a slow run posts nothing" "$(cat "$tmp/gh")" ""
held_ios() { : >"$tmp/gh"; SECONDS=0; hold_for_cloud 12 abc 1 ios.yml >"$tmp/note" 2>"$tmp/err" && echo held || echo free; }
api_jobs="$ios_good"
expect "a green iPhone run frees the PR" "$(held_ios)" free
api_jobs="${ios_good/build|completed|success/build|completed|failure}"
expect "a red iPhone run holds the PR" "$(held_ios)" held
expect "the hold names the iPhone build" "$(grep -c 'body=Held at abc: the iPhone run failed in build\.' "$tmp/gh")" 1
: >"$verify_dir/shadow/off"
expect "shadow/off does not free a red iPhone run" "$(held_ios)" held
rm "$verify_dir/shadow/off"
asked() { (hold_for_cloud() { printf '%s ' "${4:-ci.yml}" >&3; return 1; }; cloud_down="$1"; held_by_github 12 abc 1 "$2") 3>&1; }
expect "a web change asks for the web run only" "$(asked false apps/web/src/a.ts)" "ci.yml "
expect "a core change does not wait for the iPhone run" "$(asked false packages/core/src/a.ts)" "ci.yml "
expect "an app change asks for both runs" "$(asked false apps/ios/a.swift)" "ci.yml ios.yml "
expect "an app change needs its iPhone run when the web runs are down" "$(asked true apps/ios/a.swift)" "ios.yml "
run_id=""
expect "a missing iPhone run holds the PR" "$(held_ios)" held
cloud_run_id() { return 1; }
expect "an iPhone run that cannot be read holds the PR, no other run builds it" "$(held_ios)" held
expect "a run that cannot be read posts nothing" "$(cat "$tmp/gh")" ""
eval "$cloud_run_id_real"
waited() { : >"$tmp/gh"; : >"$tmp/slept"; SECONDS=0; (sleep() { echo slept >>"$tmp/slept"; SECONDS=999; }; held_by_github 12 abc 500 apps/ios/a.swift >/dev/null 2>&1); grep -c slept "$tmp/slept"; }
cloud_down=true
run_id=7 api_jobs="${ios_good/build|completed|success/build|in_progress|null}"
expect "a running iPhone build is not waited for" "$(waited)" 0
expect "a running iPhone build posts nothing" "$(cat "$tmp/gh")" ""
run_id=""
expect "a missing iPhone run is not waited for and gets no status" "$(waited) $(held_ios) $(grep -c '^status' "$tmp/gh")" "0 held 0"
run_id=7 api_jobs="${ios_good/build|completed|success/build|completed|cancelled}"
expect "an unfinished iPhone run gets no status" "$(held_ios) $(grep -c '^status' "$tmp/gh")" "held 0"
expect "an unfinished iPhone run still says how to start one" "$(grep -c 'body=Held at abc: the iPhone run is missing or incomplete' "$tmp/gh")" 1
api_jobs="${ios_good/build|completed|success/build|completed|failure}"
expect "a red iPhone run still gets a status" "$(held_ios) $(grep -c '^status failure' "$tmp/gh")" "held 1"
run_id=7

work="$tmp/work" verify_dir="$tmp/verify" base=main kept=(0) features=("") prs=(12)
mkdir -p "$verify_dir/shadow"
git() {
  case "$*" in
    *"rev-parse HEAD") echo abc ;;
    *"--name-only"*) printf '%s\n' "$files" ;;
  esac
}
shadow_push() { shadow_branch="shadow/x-$((batches += 1))"; }
test_batch() {
  if $cloud_only_holdouts; then ran="$ran hidden"; return "$hidden_code"; fi
  ran="$ran full" logbase="$tmp/log" stage_took="$lane_took"
  echo "$stage_limit" >"$tmp/limit"
  printf '%s' "$lane_failed" >"$logbase.failed"
  rm -f "$logbase.timeout"
  [ "$lane_code" -eq 0 ] || ! $lane_stopped || : >"$logbase.timeout"
  return "$lane_code"
}
fresh() { rm -rf "$verify_dir/shadow" && mkdir -p "$verify_dir/shadow"; files=packages/core/src/a.ts features=("") api_jobs="$good" run_id=7 hidden_code=0 lane_code=0 lane_failed="" lane_stopped=true lane_took=1100 stage_limit=1200 audit_limit=1800 batches=0; }
go() { ran=""; SECONDS=0; CLOUD_BATCH_WAIT=1; cloud_only_holdouts=false; stage >"$tmp/out" 2>&1; echo "$? $ran" >"$tmp/result"; cat "$tmp/result"; }
decided() { sed -n 's/^decided: //p' "$verify_dir/shadow/x-$1.txt"; }
fresh; go >/dev/null
expect "a green batch merges without a run here" "$(cat "$tmp/result")" "0 "
expect "the record says GitHub decided" "$(decided 1)" cloud
fresh; features=("polish "); go >/dev/null
expect "hidden checks still run here" "$(cat "$tmp/result")" "0  hidden"
fresh; features=("polish "); hidden_code=1; go >/dev/null
expect "failed hidden checks end in the full run" "$(cat "$tmp/result")" "0  hidden full"
for case in skipped neutral cancelled other_sha missing_job sixth red open; do
  fresh; api_jobs="${!case}"; go >/dev/null
  expect "a batch with a GitHub run that is $case runs in full here" "$(cat "$tmp/result")" "0  full"
done
fresh; run_id=""; go >/dev/null
expect "a batch with no GitHub run runs in full here" "$(cat "$tmp/result")" "0  full"
fresh; api_jobs="$red"; go >/dev/null
expect "a red GitHub run that passes here is printed" "$(grep -c '^DISAGREEMENT' "$tmp/out")" 1
fresh; api_jobs="$red" lane_code=1 lane_failed=$'e2e\n'; go >/dev/null
expect "a planted failure does not merge" "$(cat "$tmp/result")" "1  full"
fresh; files=$'packages/core/src/a.ts\n.github/workflows/ci.yml'; go >/dev/null
expect "a batch that edits ci.yml runs in full here" "$(cat "$tmp/result")" "0  full"
cloud_run_id() { return 1; }
fresh; go >/dev/null
expect "a batch whose GitHub run cannot be read runs in full here" "$(cat "$tmp/result")" "0  full"
eval "$cloud_run_id_real"
moved() (
  unset -f git
  repo="$tmp/moved" && work="$repo" verify_dir="$tmp/none" shadow_branch=x && git init -q -b main "$repo" && cd "$repo" || exit
  mkdir -p "$(dirname "$1")" apps/web/src && seq 50 >"$1" && git add -A && git -c user.name=t -c user.email=t@t commit -qm one && base="$(git rev-parse HEAD)"
  git mv "$1" apps/web/src/moved.ts && git -c user.name=t -c user.email=t@t commit -qm two && cloud_mode
)
expect "a script moved into the app runs here" "$(moved scripts/a.sh)" local
expect "a workflow moved into the app runs here" "$(rm -rf "$tmp/moved"; moved .github/workflows/ci.yml)" local
expect "a source file moved within the app may use GitHub" "$(rm -rf "$tmp/moved"; moved apps/web/src/old.ts)" cloud
fresh; echo off >"$verify_dir/shadow/off"; go >/dev/null
expect "GitHub decides nothing while it is switched off" "$(cat "$tmp/result")" "0  full"
audit() { fresh; for n in 1 2 3; do echo "decided: cloud" >"$verify_dir/shadow/old-$n.txt"; done; }
switched() { [ -f "$verify_dir/shadow/off" ] && echo off || echo on; }
audit; go >/dev/null
expect "the fourth batch also runs in full here" "$(cat "$tmp/result") $(decided 1) $(switched)" "0  full audit on"
audit; api_jobs="$red"; go >/dev/null
expect "an audit where only GitHub fails switches it off" "$(switched)" off
audit; lane_code=1 lane_failed=$'check\n'; go >/dev/null
expect "an audit where only the lane fails switches it off" "$(cat "$tmp/result") $(switched)" "1  full off"
audit; lane_code=1 lane_failed=$'holdout\n'; go >/dev/null
expect "a hidden check GitHub never runs is no disagreement" "$(switched)" on
evidence() { sed -n 's/^audit: //p' "$verify_dir/shadow/x-$1.txt"; }
audit; lane_code=1; rm -f "$tmp"/log.*; go >/dev/null
expect "an audit that runs out of time here goes by GitHub" "$(cat "$tmp/result") $(decided 1) $(switched)" "0  full cloud on"
audit; lane_code=1 features=("polish ") hidden_code=1; go >/dev/null
expect "out of time with a failed hidden check does not merge" "$(cat "$tmp/result") $(switched)" "1  full hidden on"
audit; lane_code=1 api_jobs="$red"; go >/dev/null
expect "out of time with a red GitHub run does not merge" "$(cat "$tmp/result")" "1  full"
fresh; files=scripts/a.sh lane_code=1; go >/dev/null
expect "a script change out of time does not merge on GitHub's word" "$(cat "$tmp/result")" "1  full"
audit; lane_code=1; echo '  1) [chromium] › e2e/a.e2e.ts:1:1 › a' >"$tmp/log.e2e1.log"; go >/dev/null
expect "a browser failure seen before the limit still counts" "$(cat "$tmp/result")" "1  full"
printf '  1) [chromium] › e2e/a.e2e.ts:1:1 › a\n  1 flaky\n  9 passed (1m)\n' >"$tmp/log.e2e1.log"; audit; lane_code=1; go >/dev/null
expect "a flaky test in a finished half does not" "$(cat "$tmp/result")" "0  full"
rm -f "$tmp"/log.*
for part in check holdout; do
  audit; lane_code=1; echo ' FAIL  src/a.test.ts > a' >"$tmp/log.$part.log"; go >/dev/null
  expect "a unit failure seen before the limit in $part still counts" "$(cat "$tmp/result")" "1  full"
  rm -f "$tmp"/log.*
done
audit; lane_code=1; printf ' FAIL  src/a.test.ts > a\nPassed alone: apps/api src/a.test.ts\n' >"$tmp/log.check.log"; go >/dev/null
expect "a unit test that then passed alone does not" "$(cat "$tmp/result")" "0  full"
rm -f "$tmp"/log.*
audit; lane_code=1 lane_stopped=false; go >/dev/null
expect "a run that dies without a named failure does not merge" "$(cat "$tmp/result") $(evidence 1)" "1  full no evidence (1 of 2)"
audit; lane_code=1 lane_stopped=false api_jobs="$red"; go >/dev/null
expect "a crash here is no evidence when GitHub is red either" "$(evidence 1)" "no evidence (1 of 2)"
why() ( logbase="$tmp/why"; rm -f "$logbase".*; "$@"; ran_out && echo "out of time" || echo failure )
stopped() { : >"$logbase.timeout"; }
expect "a stage that never started is a failure" "$(why true)" failure
no_install() { echo 'npm error code ECONNRESET' >"$logbase.check.log"; }
expect "a check that died in npm install is a failure" "$(why no_install)" failure
type_error() { stopped; printf '\033[96msrc/a.ts\033[0m(1,1): \033[91merror\033[0m TS2322: no\n' >"$logbase.check.log"; }
expect "a type error printed before the limit is a failure" "$(why type_error)" failure
lint_error() { stopped; printf '\033[31mFound 1 error.\033[0m\n' >"$logbase.check.log"; }
expect "a lint error printed before the limit is a failure" "$(why lint_error)" failure
lint_warning() { stopped; printf 'Found 466 warnings.\n' >"$logbase.check.log"; }
expect "a lint warning is not" "$(why lint_warning)" "out of time"
cut_off() { stopped; echo 'Running 900 tests using 2 workers' | tee "$logbase.e2e1.log" >"$logbase.e2e2.log"; }
expect "two browser halves cut off by the limit are out of time" "$(why cut_off)" "out of time"
watched() (
  eval "$(sed -n '/^test_batch()/,/^}/p' "$here/merge-pr.sh")"
  logmain="$tmp/watched-$1" attempt=1 work="$tmp/w" stage_limit=1
  install() { :; }; copy_tree() { :; }; add_holdouts() { :; }
  case "$1" in slow) run_stage() { sleep 20; } ;; dies) run_stage() { return 1; } ;; esac
  test_batch >/dev/null 2>&1; [ -f "$logbase.timeout" ] && echo stopped || echo "no mark"
)
expect "the watchdog marks a stage it stops" "$(watched slow)" stopped
expect "a stage that dies by itself has no mark" "$(watched dies)" "no mark"
set -m; (logbase="$tmp/lint"; part check false) >/dev/null 2>&1 & wait $! 2>/dev/null; set +m
expect "a check that dies in lint or types is a failure" "$(logbase="$tmp/lint"; cat "$logbase.failed"; ran_out && echo "out of time")" check
expect "and it died by running, with no missing helper" "$(cat "$tmp/lint.check.log")" ""
seen() { local n=0 line; for line in "$@"; do n=$((n + 1)); printf 'decided: audit\naudit: %s\n' "$line" >"$verify_dir/shadow/old-$n.txt"; done; }
audit; go >/dev/null
expect "a finished audit that agrees says so" "$(evidence 1)" agrees
audit; lane_code=1 api_jobs="$red" lane_failed=$'check\n'; go >/dev/null
expect "failing on both sides agrees" "$(evidence 1)" agrees
audit; lane_code=1; go >/dev/null
expect "an audit out of time is no evidence" "$(evidence 1)" "no evidence (1 of 2)"
audit; api_jobs="$open"; go >/dev/null
expect "an audit GitHub has not finished is no evidence" "$(evidence 1)" "no evidence (1 of 2)"
fresh; seen "no evidence (1 of 2)"; go >/dev/null
expect "the batch after an audit without evidence is an audit" "$(cat "$tmp/result") $(evidence 1)" "0  full agrees"
go >/dev/null
expect "and then GitHub decides again" "$(cat "$tmp/result")" "0 "
two=("no evidence (1 of 2)" "no evidence (2 of 2)")
fresh; seen agrees "no evidence (1 of 2)"; lane_code=1; go >/dev/null
expect "the second one in a row is counted" "$(evidence 1)" "no evidence (2 of 2)"
fresh; seen "${two[@]}"; lane_code=1; go >/dev/null
expect "after two GitHub decides nothing" "$(cat "$tmp/result") $(evidence 1)" "1  full no evidence (paused)"
fresh; seen agrees "${two[@]}"; go >/dev/null; go >/dev/null
expect "one finished audit that agrees ends the pause" "$(evidence 1) $(cat "$tmp/result")" "agrees 0 "
limit() { cat "$tmp/limit"; }
audit; go >/dev/null
expect "an audit gets 30 minutes" "$(limit) $stage_limit" "1800 1200"
fresh; seen "${two[@]}"; go >/dev/null
expect "a paused run keeps the normal limit" "$(limit)" 1200
fresh; files=scripts/a.sh; go >/dev/null
expect "a run that decides a merge keeps the normal limit" "$(limit)" 1200
audit; lane_took=1500; go >/dev/null
expect "a long audit merges when GitHub passed too" "$(cat "$tmp/result") $(evidence 1)" "0  full agrees"
audit; lane_took=1500 api_jobs="$open"; go >/dev/null
expect "a long audit merges nothing on its own" "$(cat "$tmp/result") $(evidence 1)" "1  full no evidence (1 of 2)"
audit; api_jobs="$open"; go >/dev/null
expect "an audit inside the normal limit still decides" "$(cat "$tmp/result")" "0  full"
expect "a full run gets 30 minutes, an audit too" "$(grep -E '^(stage|audit)_limit=' "$here/merge-pr.sh" | paste -sd ' ' -)" "stage_limit=1800 audit_limit=1800"
slow_pr() (
  logbase="$tmp/slow" heads=(abcdef012345) prs=(12) features=("") failed_prs="" dry=false stage_limit=1200
  rm -f "$logbase".*; : >"$logbase.timeout"; [ -z "${1:-}" ] || echo "$1" >"$logbase.failed"
  stack() { kept=("$@"); }
  stage() { return 1; }
  verified_on_main() { return 1; }
  flaky_batch() { return 1; }
  lane_fault() { return 1; }
  resolve() { echo "status $2" >>"$tmp/said"; }
  report_fail() { echo "verdict FAIL" >>"$tmp/said"; }
  gh() {
    case "$*" in
      *--paginate*) cat "$tmp/comments" && [ -z "${unreadable:-}" ] ;;
      *"labels[]=needs-lead"*) echo "label" >>"$tmp/said" ;;
      *body=*) echo "comment" >>"$tmp/said"; sed -n 's/.*body=//p' <<<"$*" >>"$tmp/comments" ;;
    esac
  }
  : >"$tmp/said"; land 0 >/dev/null 2>&1; echo "$(paste -sd ' ' "$tmp/said")$failed_prs"
)
: >"$tmp/comments"
expect "a PR out of time keeps its PASS and is told once" "$(slow_pr)" "status error comment 12"
expect "a second time at the same commit goes to the lead" "$(slow_pr)" "status error label comment 12"
expect "a PR that fails a test still gets a FAIL" "$(slow_pr check)" "status failure verdict FAIL 12"
expect "a PR whose comments cannot be read gets no second comment" "$(unreadable=1; slow_pr)" "status error 12"
exit "$fails"
