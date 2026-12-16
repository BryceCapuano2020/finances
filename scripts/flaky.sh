#!/usr/bin/env bash
set -euo pipefail
days="${1:-3}"
logs="$(git rev-parse --path-format=absolute --git-common-dir)/merge-logs"
find "$logs" -maxdepth 1 -name '*-try*.e2e.log' -mtime "-$days" -print0 |
  xargs -0 awk '
    /^ +[0-9]+ (flaky|failed)$/ { kind = $2; next }
    /^ +[0-9]+ [a-z]+$/ { kind = "" }
    kind && /›/ { sub(/^ +/, ""); gsub(/:[0-9]+:[0-9]+/, ""); print kind "\t" $0 }
  ' |
  sed -E 's/ *(─)+ *$//' |
  sort | uniq -c | sort -rn |
  awk -F'\t' -v days="$days" 'NR == 1 { print "Unstable e2e tests in merge runs, last " days " days:" } { print }'
