#!/usr/bin/env bash
set -euo pipefail
pr="${1:?usage: scripts/merge-pr.sh <pr-number>}"
gh pr checks "$pr" || { echo "Checks are not green. Not merging." >&2; exit 1; }
gh pr merge "$pr" --squash --delete-branch
