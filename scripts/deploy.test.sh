#!/usr/bin/env bash
set -o pipefail
unset DEPLOY_SHA OVER_LIVE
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

effect() {
  local dir n=0 sql
  dir="$(mktemp -d "$tmp/m.XXXX")"
  for sql in "$@"; do n=$((n + 1)); printf '%s\n' "$sql" >"$dir/000$n.sql"; done
  [ "$n" -gt 0 ] || { node "$here/migration-effect.ts" | cut -d: -f1; return; }
  node "$here/migration-effect.ts" "$dir"/*.sql | cut -d: -f1
}
table='CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT NOT NULL);'
copy='CREATE TRIGGER t AFTER UPDATE OF name ON categories WHEN OLD.name <> NEW.name BEGIN'
expect "a new table only adds" "$(effect "$table")" adds
expect "a new column only adds" "$(effect 'ALTER TABLE accounts ADD COLUMN seen_on TEXT;')" adds
expect "a new index only adds" "$(effect 'CREATE INDEX IF NOT EXISTS i ON accounts (name);')" adds
expect "several additions in several files only add" "$(effect "$table" "ALTER TABLE accounts ADD seen_on TEXT; -- a note; with a semicolon
/* and; another */ CREATE INDEX i ON notes (body);")" adds
expect "a trigger that fills a table from the same release only adds" "$(effect "$table" "$copy
  -- Keep the first; name.
  INSERT INTO notes (id, body) SELECT OLD.id, OLD.name WHERE NOT EXISTS (SELECT 1 FROM notes WHERE id = OLD.id);
END;")" adds
expect "text that looks like SQL inside a default is not a statement" "$(effect "CREATE TABLE a (b TEXT DEFAULT '; DELETE FROM accounts; -- it''s');")" adds
expect "nothing pending only adds" "$(effect)" adds
for sql in \
  "UPDATE accounts SET name = 'x';" \
  "DELETE FROM accounts;" \
  "INSERT INTO categories (id) VALUES ('x');" \
  "DROP TABLE goals;" \
  "DROP INDEX i;" \
  "ALTER TABLE accounts DROP COLUMN name;" \
  "ALTER TABLE accounts RENAME TO old_accounts;" \
  "ALTER TABLE accounts RENAME COLUMN name TO title;" \
  "CREATE UNIQUE INDEX u ON accounts (name);" \
  "CREATE TABLE copy AS SELECT * FROM accounts;" \
  "CREATE VIEW v AS SELECT 1;" \
  "PRAGMA foreign_keys = OFF;" \
  "WITH x AS (SELECT 1) DELETE FROM accounts;" \
  "$copy UPDATE accounts SET name = NEW.name; END;" \
  "$copy INSERT INTO settings (id) VALUES (NEW.id); END;" \
  "$copy SELECT RAISE(ABORT, 'no'); END;" \
  "CREATE TABLE a (b TEXT); update accounts set name = 'x'" \
  "CREATE TABLE a (b TEXT DEFAULT 'open;"; do
  expect "changes or cannot tell: ${sql:0:60}" "$(effect "$sql")" changes
done
expect "a trigger that replaces rows changes data" "$(effect "$table" "$copy INSERT OR REPLACE INTO notes VALUES (NEW.id, NEW.name); END;")" changes
expect "a trigger that updates on conflict changes data" "$(effect "$table" "$copy INSERT INTO notes VALUES (NEW.id, NEW.name) ON CONFLICT (id) DO UPDATE SET body = excluded.body; END;")" changes
expect "a trigger that inserts and then deletes changes data" "$(effect "$table" "$copy INSERT INTO notes VALUES (NEW.id, NEW.name); DELETE FROM accounts; END;")" changes
expect "one changing file among additions changes data" "$(effect "$table" "DELETE FROM accounts;")" changes
expect "a missing file counts as changing data" "$(node "$here/migration-effect.ts" "$tmp/none.sql" 2>/dev/null | cut -d: -f1)" changes

eval "$(sed -n '/^plan_rollback()/,/^}/p; /^rollback_hint()/,/^}/p; /^live_survives_new_rows()/,/^}/p; /^deploy_tags()/p' "$here/deploy.sh")"
git -C "$tmp/r" -c user.name=t -c user.email=t@example.invalid tag -a deploy-1 -m "Deploy x version aaaa-1" "$tested"
plan() {
  (
    cd "$tmp/r" && reader_fix="${2-$tested}"
    root="$tmp/app" bookmark=book-1 sha=abc1234 log="$tmp/deploy-log" node_run=() before=aaaa-1 uploading=1
    live_version() { echo bbbb-2; }
    rm -rf "$root" "$log" && mkdir -p "$root/apps/api/migrations" "$root/scripts" && cp "$here/migration-effect.ts" "$root/scripts/"
    echo "$table" >"$root/apps/api/migrations/0901_notes.sql"
    echo "DELETE FROM accounts;" >"$root/apps/api/migrations/0902_clean.sql"
    plan_rollback "$1" >/dev/null
    rollback_hint 2>&1
    cat "$log"
  )
}
restores() { grep -c 'time-travel restore' <<<"$1"; }
added="$(plan '│ 0901_notes.sql │')"
expect "a failed deploy that only added keeps the database" "$(restores "$added") $(grep -c 'wrangler rollback' <<<"$added")" "0 1"
expect "the log says the Worker alone goes back, and why" "$(grep -c 'abc1234 failed, roll back: worker only (.*0901_notes.sql' <<<"$added")" 1
both="$(plan $'│ 0901_notes.sql │\n│ 0902_clean.sql │')"
expect "a failed deploy that changed data restores the database" "$(restores "$both") $(grep -c 'wrangler rollback' <<<"$both")" "1 1"
expect "the log says both go back, and why" "$(grep -c 'abc1234 failed, roll back: worker and database (.*DELETE' <<<"$both")" 1
expect "no pending migration keeps the database" "$(restores "$(plan '✅ No migrations to apply!')")" 0
expect "an unreadable migration list restores the database" "$(restores "$(plan 'something went wrong')")" 1
expect "a listed file that is not here restores the database" "$(restores "$(plan '│ 0999_gone.sql │')")" 1
expect "a list cut off in the middle of a name restores the database" "$(restores "$(plan $'│ 0901_notes.sql │\n│ 0903_a_very_long_na │')")" 1
older="$(plan '│ 0901_notes.sql │' "$tip")"
expect "a live version that cannot read a newer change log restores the database too" "$(restores "$older") $(grep -c 'wrangler rollback' <<<"$older")" "1 1"
expect "the log says the live version is the reason" "$(grep -c 'abc1234 failed, roll back: worker and database (.*live version' <<<"$older")" 1
git -C "$tmp/r" tag -d deploy-1 >/dev/null
expect "an unknown live version restores the database too" "$(restores "$(plan '│ 0901_notes.sql │')")" 1
expect "the reader fix is named by its full commit" "$(sed -n 's/^reader_fix=//p' "$here/deploy.sh" | grep -cE '^[0-9a-f]{40}$')" 1
expect "the restore point is taken before migrations apply" "$(grep -nE 'time-travel info finances\)|migrations apply DB --remote$' "$here/deploy.sh" | grep -v dry-run | grep -oE 'travel info|migrations apply' | tr '\n' ' ')" "travel info migrations apply "

mkdir -p "$tmp/bin"
cat >"$tmp/bin/npx" <<'EOF'
#!/usr/bin/env bash
while [ "$1" != -- ]; do shift; done
shift
case "$1" in
  npm) exit 0 ;;
  node) exec "$@" ;;
esac
shift 2
echo "$*" >>"$FAKE/calls"
case "$*" in
  "deployments status --json")
    [ "$FAIL" != status ] || exit 1
    [ "$FAIL $(cat "$FAKE/live")" != "blind bbbb-2" ] || exit 1
    printf '{"versions":[{"version_id":"%s","percentage":100}]}\n' "$(cat "$FAKE/live")" ;;
  "deployments status") cat "$FAKE/live" ;;
  *"migrations list"*) echo "│ $PENDING │" ;;
  *"time-travel info"*) echo "bookmark 00000001-00000002-00000003-abc" ;;
  *"migrations apply"*)
    case "$FAIL" in moved*) echo dddd-4 >"$FAKE/live" ;; esac
    case "$FAIL" in migrate | moved-migrate) exit 1 ;; esac ;;
  deploy)
    [ "$FAIL" != upload ] || exit 1
    echo bbbb-2 >"$FAKE/live"
    echo "Current Version ID: bbbb-2" ;;
esac
EOF
printf '#!/usr/bin/env bash\ncase "$FAIL" in health | blind) echo 500 ;; *) echo 401 ;; esac\n' >"$tmp/bin/curl"
printf '#!/usr/bin/env bash\n' >"$tmp/bin/sleep"
chmod +x "$tmp/bin"/*

release() {
  (
    export GIT_CONFIG_GLOBAL=/dev/null GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
    export FAKE="$tmp/fake" FAIL="$1" PENDING="${3-0901_notes.sql}" PATH="$tmp/bin:$PATH"
    rm -rf "$FAKE" "$tmp/app" "$tmp/origin" && mkdir -p "$FAKE" "$tmp/app/scripts" "$tmp/app/apps/api/migrations"
    echo "$2" >"$FAKE/live"
    cp "$here/deploy.sh" "$here/migration-effect.ts" "$tmp/app/scripts/"
    echo 24 >"$tmp/app/.nvmrc"
    echo '{ "APP_ORIGIN": "https://app.example.invalid" }' >"$tmp/app/apps/api/wrangler.jsonc"
    echo "$table" >"$tmp/app/apps/api/migrations/0901_notes.sql"
    echo "DELETE FROM accounts;" >"$tmp/app/apps/api/migrations/0902_clean.sql"
    git init -q --bare "$tmp/origin" && cd "$tmp/app" && git init -q -b main && git add -A && git commit -qm one
    git remote add origin "$tmp/origin" && git push -q origin main
    sed -i.bak "s/^reader_fix=.*/reader_fix=$(git rev-parse HEAD)/" scripts/deploy.sh && rm scripts/deploy.sh.bak
    git commit -qam two && git push -q origin main
    GIT_COMMITTER_DATE=2026-01-01T00:00:00Z git tag -a deploy-20260101-0000-old -m "Deploy old version aaaa-1" HEAD~0
    bash scripts/deploy.sh "${MODE:---yes}" 2>&1
    echo "exit $?"
    echo "newest $(git tag -l --sort=-creatordate --format='%(contents:subject)' 'deploy-*' | grep -c 'version bbbb-2')"
    cat .git/deploy-log.txt 2>/dev/null
  )
}
has() { grep -cF -- "$2" <<<"$1"; }
changed() { grep -cE '^(deploy$|d1 migrations apply)' "$tmp/fake/calls"; }

out="$(release none aaaa-1)"
expect "a normal release deploys and tags the new version" "$(has "$out" 'exit 0') $(has "$out" 'Version: bbbb-2') $(has "$out" 'newest 1') $(has "$out" 'wrangler rollback')" "1 1 1 0"

out="$(release upload aaaa-1)"
expect "a failure before the app is replaced gives no app rollback" "$(has "$out" 'exit 1') $(has "$out" 'did not replace the app') $(has "$out" 'wrangler rollback') $(has "$out" 'time-travel restore')" "1 1 0 0"
expect "the log says nothing goes back" "$(has "$out" 'failed, roll back: nothing')" 1

out="$(release migrate aaaa-1 $'0901_notes.sql │\n│ 0902_clean.sql')"
expect "a failed migration gives the database restore only" "$(has "$out" 'did not replace the app') $(has "$out" 'wrangler rollback') $(has "$out" 'time-travel restore finances --bookmark=00000001-00000002-00000003-abc') $(has "$out" 'failed, roll back: database')" "1 0 1 1"

out="$(release health aaaa-1)"
expect "an unhealthy new app names the version to return to" "$(has "$out" 'exit 1') $(has "$out" '(cd apps/api && npx wrangler rollback aaaa-1)') $(has "$out" 'did not replace the app')" "1 1 0"

out="$(release blind aaaa-1)"
expect "an unreadable version after a failure still names the version to return to" "$(has "$out" 'Cannot read the live version') $(has "$out" 'npx wrangler rollback aaaa-1')" "1 1"

out="$(MODE=--dry-run release status aaaa-1)"
expect "a dry run reads and changes nothing remote" "$(has "$out" 'exit 0') $(cat "$tmp/fake/calls" 2>/dev/null | wc -l | tr -d ' ')" "1 0"

for when in moved moved-migrate; do
  out="$(release "$when" aaaa-1)"
  expect "$when: another release during this one is never rolled back" "$(has "$out" 'exit 1') $(has "$out" 'did not replace the app') $(has "$out" 'wrangler rollback') $(grep -cx deploy "$tmp/fake/calls")" "1 1 0 0"
done

out="$(release none cccc-3)"
expect "a live app that the newest tag did not make stops the release" "$(has "$out" 'exit 1') $(has "$out" 'the live app is version cccc-3, not aaaa-1') $(changed)" "1 1 0"
out="$(OVER_LIVE=cccc-3 release none cccc-3)"
expect "naming the live version releases over it" "$(has "$out" 'exit 0') $(has "$out" 'newest 1')" "1 1"
expect "and counts the unknown live version as unable to read new tables" "$(has "$out" 'roll back: worker and database')" 1
out="$(OVER_LIVE=dddd-4 release none cccc-3)"
expect "naming another version still stops" "$(has "$out" 'exit 1') $(changed)" "1 0"

out="$(release status aaaa-1)"
expect "an unreadable live version stops before any change" "$(has "$out" 'exit 1') $(has "$out" 'cannot read the live version') $(changed)" "1 1 0"
exit $fails
