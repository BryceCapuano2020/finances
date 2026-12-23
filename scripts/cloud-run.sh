#!/usr/bin/env bash
cloud_jobs=("check" "e2e (1)" "e2e (2)" "e2e (3)" "e2e (4)")
ios_jobs=("touched" "build")
cloud_api="repos/{owner}/{repo}/actions"

touches_ios() { grep -E '^(apps/ios|packages/(bridge|views))/' >/dev/null; }

judge_jobs() {
  local sha="$1" want=("${cloud_jobs[@]}") lines name status conclusion job_sha red="" open=false odd=false
  lines="$(grep . || true)"
  if [ "${2:-ci.yml}" = ios.yml ]; then want=("${ios_jobs[@]}") lines="$(grep -v '^report|' <<<"$lines" || true)"; fi
  while IFS='|' read -r name status conclusion job_sha; do
    [ -n "$name" ] || continue
    [ "$job_sha" = "$sha" ] || odd=true
    case "$status:$conclusion" in
      completed:success) ;;
      completed:failure | completed:timed_out) red="$red, $name" ;;
      completed:*) odd=true ;;
      *) open=true ;;
    esac
  done <<<"$lines"
  if [ "$(cut -d'|' -f1 <<<"$lines" | sort)" != "$(printf '%s\n' "${want[@]}" | sort)" ]; then odd=true; fi
  if [ -n "$red" ]; then echo "red ${red#, }"
  elif $open || [ -z "$lines" ] || [ "${2:-}:$lines" = "ios.yml:touched|completed|success|$sha" ]; then echo running
  elif $odd; then echo incomplete
  else echo pass; fi
}

cloud_run_id() {
  local workflow="${3:-ci.yml}"
  gh api "$cloud_api/workflows/$workflow/runs?head_sha=$1&event=$2&per_page=50" \
    --jq "[.workflow_runs[] | select(.path == \".github/workflows/$workflow\")] | max_by(.run_number) | .id // empty" 2>/dev/null
}

cloud_state() {
  local run jobs
  run="$(cloud_run_id "$1" "$2" "${3:-ci.yml}")" || { echo unreadable; return; }
  [ -n "$run" ] || { echo none; return; }
  jobs="$(gh api "$cloud_api/runs/$run/jobs?per_page=100" --jq '.jobs[] | "\(.name)|\(.status)|\(.conclusion)|\(.head_sha)"' 2>/dev/null)" || { echo unreadable; return; }
  judge_jobs "$1" "${3:-ci.yml}" <<<"$jobs"
}

cloud_outage() {
  local head
  [ "$#" -ge 2 ] || return 1
  for head in "$@"; do [ "$(cloud_state "$head" pull_request)" = none ] || return 1; done
}

cloud_settled() {
  local state deadline="$3" refused=0
  while :; do
    state="$(cloud_state "$1" "$2" "${4:-ci.yml}")"
    case "$state" in pass | red* | incomplete) break ;; none) [ "$2" = push ] || break ;; unreadable) refused=$((refused + 1)); [ "$refused" -lt 3 ] || break ;; esac
    [ "$SECONDS" -lt "$deadline" ] || break
    sleep "${CLOUD_POLL:-20}"
  done
  [ "$state" != running ] || state=late
  echo "$state"
}

cloud_logs() {
  local run ids id
  run="$(cloud_run_id "$1" "$2")" && [ -n "$run" ] || return 1
  ids="$(gh api "$cloud_api/runs/$run/jobs?per_page=100" --jq ".jobs[] | select($3) | .id" 2>/dev/null)" || return 1
  for id in $ids; do
    gh api "$cloud_api/jobs/$id/logs" 2>/dev/null | sed -E 's/^[^ ]*Z //' || return 1
  done
}

cloud_failed_tests() { cloud_logs "$1" "$2" '.conclusion == "failure"' | perl -ne 's/\e\[[0-9;]*m//g; print "$1\n" if /^ +\d+\) (\[.*\S)/ || /^ FAIL +(.+)/' | sort -u | head -n 3; }

cloud_flaky_tests() {
  cloud_logs "$1" "$2" '.name | startswith("e2e")' |
    perl -ne 's/\e\[[0-9;]*m//g; if (/^ +\d+ flaky/) { $on = 1; next } $on = 0 if /^ +\d+ /; print if $on && /›/'
}

cloud_safe_files() {
  local file some=false
  while IFS= read -r file; do
    [ -n "$file" ] || continue
    some=true
    ! is_gate_file "$file" || return 1
    case "$file" in
      */package.json | */package-lock.json | apps/web/src/boot/plugin.ts | apps/web/src/boot/closure.ts) return 1 ;;
      packages/*/src/* | apps/*/src/* | apps/web/e2e/* | apps/api/migrations/* | apps/ios/* | docs/*) ;;
      apps/api/test/arch/*.ts | apps/api/test/changes/*.ts | apps/api/test/mcp/*.ts | apps/api/test/plaid/*.ts | apps/api/test/sync/*.ts) ;;
      *) return 1 ;;
    esac
  done
  $some
}

audit_due() {
  if [ "$1" -lt 20 ]; then [ $(($1 % 4)) -eq 3 ]; else [ $(($1 % 10)) -eq 9 ]; fi
}
