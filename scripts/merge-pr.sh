#!/usr/bin/env bash
set -euo pipefail
pr="${1:?usage: scripts/merge-pr.sh <pr-number>}"
node=(npx -y -p node@24 --)
root="$(git rev-parse --show-toplevel)"
lock="$(git rev-parse --path-format=absolute --git-common-dir)/merge-pr.lock"
work="$(mktemp -d)"

until mkdir "$lock" 2>/dev/null; do
  holder="$(cat "$lock/pid" 2>/dev/null || true)"
  if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then rm -rf "$lock"; continue; fi
  echo "Waiting for another merge to finish." >&2
  sleep 10
done
echo $$ >"$lock/pid"
cleanup() {
  git -C "$root" worktree remove --force "$work" 2>/dev/null || rm -rf "$work"
  rm -rf "$lock"
}
trap cleanup EXIT

read -r head draft < <(gh pr view "$pr" --json headRefOid,isDraft -q '"\(.headRefOid) \(.isDraft)"')
title="$(gh pr view "$pr" --json title -q .title)"
[ "$draft" = "false" ] || { echo "PR $pr is a draft. Mark it ready first." >&2; exit 1; }
[[ "$title" =~ ^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?:\ .+ ]] ||
  { echo "PR title is not a conventional commit: $title" >&2; exit 1; }

git -C "$root" fetch -q origin main "pull/$pr/head"
base="$(git -C "$root" rev-parse origin/main)"
git -C "$root" worktree add -q --detach "$work" "$base"
git -C "$work" -c user.name=local-ci -c user.email=local-ci@localhost merge -q --no-edit "$head" ||
  { echo "PR $pr does not merge cleanly with main. Rebase it." >&2; exit 1; }

status() { gh api -X POST "repos/{owner}/{repo}/statuses/$head" -f state="$1" -f context=local-ci -f description="$2" >/dev/null; }
status pending "Running check and Playwright"
port=$((20000 + RANDOM % 20000))
if ! (cd "$work" && "${node[@]}" npm ci --no-audit --no-fund >/dev/null &&
  "${node[@]}" npm run check &&
  cd apps/web && E2E_PORT="$port" "${node[@]}" npx playwright test --reporter=line); then
  status failure "Check or Playwright failed"
  echo "Local CI failed. Not merging." >&2
  exit 1
fi

git -C "$root" fetch -q origin main
[ "$(git -C "$root" rev-parse origin/main)" = "$base" ] || { echo "main moved during the run. Run again." >&2; exit 1; }
status success "Check and Playwright passed on the merge with main"
gh pr merge "$pr" --squash --match-head-commit "$head"
