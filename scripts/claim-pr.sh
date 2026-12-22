#!/usr/bin/env bash
set -uo pipefail
usage() {
  cat >&2 <<'TXT'
Usage: scripts/claim-pr.sh --check <number>              may a lane work on this issue or PR?
       scripts/claim-pr.sh --claim <number>              check, post "Fixer claimed at <time>", stop if another lane was first
       scripts/claim-pr.sh --blocked <number> "<cause>"  hand it to the lead and stop
Exit 0: go ahead. Exit 1: leave it alone.
TXT
  exit 2
}
mode="${1:-}"; pr="${2:-}"; cause="${3:-}"
[[ "$pr" =~ ^[0-9]+$ ]] || usage
api="repos/{owner}/{repo}/issues/$pr"

stop() { echo "#$pr: $1 Leave it alone and take the next one."; exit 1; }
unreadable() { echo "#$pr: cannot read it from GitHub, so it is not claimed." >&2; exit 1; }

hand_to_lead() {
  gh api -X POST "$api/labels" -f 'labels[]=needs-lead' >/dev/null || { echo "#$pr: could not add the needs-lead label." >&2; exit 1; }
  gh api -X POST "$api/comments" -f body="Needs lead: $1" >/dev/null || { echo "#$pr: labelled needs-lead, but the comment failed." >&2; exit 1; }
}

fails_since_lead() {
  jq -s '
    add // [] | map(select(.author_association == "OWNER"))
    | (map(.body | test("^Lead\\b")) | rindex(true)) as $lead
    | .[(if $lead == null then 0 else $lead + 1 end):]
    | map(.body | select(test("^Verifier FAIL at [0-9a-f]+")) | select(split("\n\n")[0] | test("conflicts? with (current )?main|does not merge"; "i") | not)
        | capture("^Verifier FAIL at (?<sha>[0-9a-f]{7})").sha)
    | unique | length'
}

active_claims() {
  jq -s 'add // [] | map(select(.author_association == "OWNER" and (.body | startswith("Fixer claimed")) and (now - (.created_at | fromdateiso8601) < 5400)) | .id) | sort | .[]'
}
read_comments() { gh api --paginate "$api/comments?per_page=100"; }

labels="$(gh api "$api" --jq '.labels[].name')" || unreadable
labelled=false
if grep -qx needs-lead <<<"$labels"; then labelled=true; fi

case "$mode" in
  --blocked)
    [ -n "$cause" ] || usage
    ! $labelled || stop "already labelled needs-lead."
    hand_to_lead "$cause"
    echo "#$pr: handed to the lead. Stop work on it."
    ;;
  --check | --claim)
    ! $labelled || stop "labelled needs-lead."
    comments="$(read_comments)" || unreadable
    fails="$(fails_since_lead <<<"$comments")" || unreadable
    [[ "$fails" =~ ^[0-9]+$ ]] || unreadable
    if [ "$fails" -ge 3 ]; then
      hand_to_lead "$fails verifier FAILs since the last lead comment. Fixing the branch is not working, so check the tests and the rule first."
      stop "$fails verifier FAILs, now labelled needs-lead."
    fi
    if [ "$mode" = --claim ]; then
      held="$(active_claims <<<"$comments")" || unreadable
      [ -z "$held" ] || stop "another lane claimed it less than 90 minutes ago."
      mine="$(gh api -X POST "$api/comments" -f body="Fixer claimed at $(date -u +'%Y-%m-%d %H:%M UTC')" --jq .id)" || mine=""
      [[ "$mine" =~ ^[0-9]+$ ]] || { echo "#$pr: could not post the claim." >&2; exit 1; }
      sleep "${CLAIM_SETTLE:-5}"
      comments="$(read_comments)" || unreadable
      first="$(active_claims <<<"$comments" | head -1)"
      [ "$first" = "$mine" ] || stop "another lane claimed it first."
    fi
    echo "#$pr: go ahead."
    ;;
  *) usage ;;
esac
