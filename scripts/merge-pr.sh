#!/usr/bin/env bash
set -euo pipefail
pr="${1:?usage: scripts/merge-pr.sh <pr-number>}"
read -r head draft < <(gh pr view "$pr" --json headRefOid,isDraft -q '"\(.headRefOid) \(.isDraft)"')
[ "$draft" = "false" ] || { echo "PR $pr is a draft. Mark it ready first." >&2; exit 1; }
gh pr checks "$pr" >/dev/null || { echo "Checks are not green. Not merging." >&2; exit 1; }
gh pr merge "$pr" --squash --match-head-commit "$head"
