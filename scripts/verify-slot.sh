#!/usr/bin/env bash
set -euo pipefail
[ $# -gt 0 ] || { echo "usage: scripts/verify-slot.sh <command>..." >&2; exit 2; }
slots=2
dir="$(git rev-parse --path-format=absolute --git-common-dir)/verify-slots"
mkdir -p "$dir"
held=""
trap '[ -z "$held" ] || rm -rf "$held"' EXIT
trap 'exit 143' INT TERM HUP
while [ -z "$held" ]; do
  for n in $(seq 1 "$slots"); do
    slot="$dir/$n"
    if mkdir "$slot" 2>/dev/null; then
      echo $$ >"$slot/pid"
      held="$slot"
      break
    fi
    pid="$(cat "$slot/pid" 2>/dev/null || true)"
    [ -z "$pid" ] || kill -0 "$pid" 2>/dev/null || rm -rf "$slot"
  done
  [ -n "$held" ] || { echo "Waiting for a verifier slot." >&2; sleep 10; }
done
"$@"
