#!/usr/bin/env bash
# shellcheck disable=SC2034
set -o pipefail
for name in $(compgen -e | grep -E '^(MERGE_|CLOUD_|VERIFY_DIR$)'); do unset "$name"; done
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=scripts/cloud-run.sh
. "$here/cloud-run.sh"
from_merge() { local f; for f in "$@"; do eval "$(sed -n "/^$f()/,/^}/p" "$here/merge-pr.sh")"; done; }
from_merge hold_for_cloud
eval "$(sed -n '/^skip()/p' "$here/merge-pr.sh")"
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

api_jobs="$good" run_id=7
gh() {
  case "$*" in
    *workflows/ci.yml/runs*) echo "$run_id" ;;
    *"/jobs?"*) printf '%s\n' "$api_jobs" ;;
    *) echo "$*" >>"$tmp/gh" ;;
  esac
}
CLOUD_POLL=0.1
status() { echo "status $2 $3" >>"$tmp/gh"; }
cloud_failed_tests() { echo "[chromium] a.e2e.ts:1:1 > it works"; }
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
exit "$fails"
