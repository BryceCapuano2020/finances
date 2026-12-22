#!/usr/bin/env bash
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
bad=0
expect() { if [ "$2" = "$3" ]; then echo "ok $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }

cat >"$tmp/gh" <<'GH'
#!/usr/bin/env bash
[ -z "${GH_DOWN:-}" ] || exit 1
all="$*"
case "$*" in
  *"-X POST"*labels*) echo "label" >>"$FAKE/calls" ;;
  *"-X POST"*comments*)
    printf 'comment %s\n' "${all##*body=}" >>"$FAKE/calls"
    [ ! -s "$FAKE/rival" ] || jq -s '.[0] + [.[1]]' "$FAKE/comments" "$FAKE/rival" >"$FAKE/next" && [ -s "$FAKE/next" ] && mv "$FAKE/next" "$FAKE/comments"
    jq --arg b "${all##*body=}" --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" '. + [{id: 500, body: $b, author_association: "OWNER", created_at: $now}]' "$FAKE/comments" >"$FAKE/next" && mv "$FAKE/next" "$FAKE/comments"
    [ -n "${NO_ID:-}" ] || echo 500
    ;;
  *comments*) cat "$FAKE/comments" ;;
  *) cat "$FAKE/labels" ;;
esac
GH
chmod +x "$tmp/gh"
export FAKE="$tmp" PATH="$tmp:$PATH" CLAIM_SETTLE=0

say() { jq -nc --arg b "$1" --arg a "${2:-OWNER}" '{body: $b, author_association: $a}'; }
setup() { printf '%s' "$1" >"$tmp/labels"; shift; printf '%s\n' "$@" | jq -s . >"$tmp/comments"; : >"$tmp/calls"; }
run() { bash "$here/claim-pr.sh" "$@" >/dev/null 2>&1; echo $?; }
calls() { cut -c1-20 "$tmp/calls" | tr '\n' ';'; }

a="$(say 'Verifier FAIL at aaaaaaa: totals differ')"
b="$(say 'Verifier FAIL at bbbbbbb: totals differ')"
c="$(say 'Verifier FAIL at ccccccc: totals differ')"
conflict="$(say 'Verifier FAIL at ddddddd: conflicts with main, rebase.')"
moved="$(say 'Verifier FAIL at eeeeeee: The PR does not merge with current main.')"
lead="$(say 'Lead: the tests are fixed, try again.')"

setup "" "$a" "$b"
expect "two FAILs may be claimed" "$(run --check 7)" 0
expect "a check posts nothing" "$(calls)" ""
expect "a claim goes ahead" "$(run --claim 7)" 0
expect "a claim posts one comment" "$(calls)" "comment Fixer claime;"

setup "" "$a" "$b" "$c"
expect "three FAILs are refused" "$(run --claim 7)" 1
expect "three FAILs label the PR and say why" "$(calls)" "label;comment Needs lead: ;"

setup "" "$a" "$b" "$conflict" "$moved"
expect "conflicts with main do not count" "$(run --check 7)" 0
setup "" "$a" "$a" "$b"
expect "two FAILs on one head count once" "$(run --check 7)" 0
setup "" "$a" "$b" "$c" "$lead" "$a"
expect "a lead comment starts the count again" "$(run --check 7)" 0
setup "" "$a" "$b" "$lead" "$a" "$b" "$c"
expect "three FAILs after a lead comment are refused" "$(run --check 7)" 1
setup "" "$a" "$b" "$c" "$(say 'Lead: go on' NONE)"
expect "a stranger cannot reset the count" "$(run --check 7)" 1
setup "" "$a" "$b" "$c" "$(say 'Leading zeros are fixed')"
expect "a word that starts with Lead does not reset the count" "$(run --check 7)" 1

setup "needs-lead" "$a"
expect "a needs-lead PR is refused" "$(run --claim 7)" 1
expect "a refused PR gets no comment" "$(calls)" ""
expect "a second blocked report is refused" "$(run --blocked 7 'again')" 1
expect "a second blocked report posts nothing" "$(calls)" ""

setup ""
expect "blocked is accepted" "$(run --blocked 7 'the cause is outside this branch')" 0
expect "blocked labels the PR and comments the cause" "$(calls)" "label;comment Needs lead: ;"
expect "the comment carries the cause" "$(grep -c "the cause is outside this branch" "$tmp/calls")" 1
expect "blocked needs a cause" "$(run --blocked 7)" 2
expect "a missing PR number is refused" "$(run --check)" 2
expect "GitHub being down refuses the claim" "$(GH_DOWN=1 run --claim 7)" 1

ago() { jq -nr --argjson m "$1" 'now - $m * 60 | todateiso8601'; }
claim() { jq -nc --argjson id "$1" --arg at "$(ago "$2")" --arg a "${3:-OWNER}" '{id: $id, body: "Fixer claimed at some time", author_association: $a, created_at: $at}'; }
rival() { claim "$@" >"$tmp/rival"; }

setup ""
rival 499 0
expect "of two claims in the same second, the later one stops" "$(run --claim 7)" 1
setup ""
rival 501 0
expect "of two claims in the same second, the earlier one goes ahead" "$(run --claim 7)" 0
: >"$tmp/rival"
setup "" "$(claim 400 30)"
expect "an active claim is refused" "$(run --claim 7)" 1
expect "an active claim is refused without posting" "$(calls)" ""
setup "" "$(claim 400 91)"
expect "a claim older than 90 minutes has lapsed" "$(run --claim 7)" 0
setup "" "$(claim 400 5 NONE)"
expect "a stranger cannot hold a claim" "$(run --claim 7)" 0
setup "" "$(claim 400 5)"
expect "a check ignores claims, so a verifier can review a claimed PR" "$(run --check 7)" 0
setup ""
expect "a claim whose id is unknown is not taken" "$(NO_ID=1 run --claim 7)" 1
exit "$bad"
