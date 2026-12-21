#!/usr/bin/env bash
set -o pipefail
here="$(cd "$(dirname "$0")" && pwd)"
eval "$(sed -n '/^on_main()/,/^}/p' "$here/deploy.sh")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fails=0
expect() { [ "$2" = "$3" ] && echo "ok $1" || { echo "FAIL $1: got '$2', want '$3'"; fails=1; }; }
g() { git -C "$tmp/r" -c user.name=t -c user.email=t@t "$@"; }
git init -q -b main "$tmp/r" && g commit -q --allow-empty -m one && tested=$(g rev-parse HEAD)
g commit -q --allow-empty -m two && tip=$(g rev-parse HEAD)
g update-ref refs/remotes/origin/main "$tip"
g checkout -q -b side "$tested" && g commit -q --allow-empty -m side && side=$(g rev-parse HEAD)
check() { (cd "$tmp/r" && on_main "$1" && echo ok || echo refused); }
expect "deploys main tip" "$(check "$tip")" ok
expect "deploys a tested commit that main has moved past" "$(check "$tested")" ok
expect "refuses a commit that is not on main" "$(check "$side")" refused
exit $fails
