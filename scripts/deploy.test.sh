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

eval "$(sed -n '/^plan_rollback()/,/^}/p; /^rollback_hint()/,/^}/p; /^live_survives_new_rows()/,/^}/p' "$here/deploy.sh")"
git -C "$tmp/r" -c user.name=t -c user.email=t@example.invalid tag -a deploy-1 -m x "$tested"
plan() {
  (
    cd "$tmp/r" && reader_fix="${2-$tested}"
    root="$tmp/app" bookmark=book-1 sha=abc1234 log="$tmp/deploy-log" node_run=()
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
exit $fails
