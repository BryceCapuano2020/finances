# Incident runbook

[deploy.md](deploy.md) says how a release works. [The rollback decision](decisions/2026-12-21-rollback-keeps-data.md) says when the database goes back.

Every step marked **Owner's yes needed** touches production, reads included. Ask each time.

## First

Write down the UTC time and what looks wrong. Find the last release. These two commands are local.

```bash
tail -n 5 "$(git rev-parse --git-common-dir)/deploy-log.txt"
git tag -l 'deploy-*' -n1 --sort=-creatordate | head -n 5
```

A release writes a log line with its time, commit and database restore point. A failed one adds a second line with `failed` and no restore point. A tag line holds the app version. The log is on the Mac that deployed. The tag's time is after the migrations ran.

Production commands below run from `apps/api`.

```bash
cd apps/api
w() { npx -y -p "node@$(cat ../../.nvmrc)" -- npx wrangler "$@"; }
```

## Bank sync fails

Syncs start from Plaid's webhook, a cron every 6 hours, Resume or Sign in, and the `sync_now` agent tool.

1. **Owner's yes needed.** Open Settings, Connections. A bank row offers Sign in, Reconnect or Resume when it needs one.
2. **Owner's yes needed.** Read the state.

```bash
w d1 execute finances --remote --command "SELECT institution_name, status, error, updated_at FROM plaid_items"
w d1 execute finances --remote --command "SELECT source, started_at, ok, error FROM sync_runs ORDER BY id DESC LIMIT 10"
```

3. **Owner's yes needed.** Read the Worker's logs in the Cloudflare dashboard. Look for `sync.run`, `cron.run` and `webhook.received`.

| What you see | Do |
|---|---|
| A sign in error such as `ITEM_LOGIN_REQUIRED` | **Owner's yes needed.** Sign in on the bank row. Do not remove the bank and link it again. |
| Status `paused` | An undone sync pauses the bank. Resume fetches the same rows again, so wait until the cause is fixed. **Owner's yes needed** to resume. |
| Every bank fails since a release | Roll back the app, below. |
| Every bank fails with no release | Check Plaid's status page and wait. The cron retries a bank once its last good sync is 11 hours old. |

Do not change `PLAID_TOKEN_KEY`. Stored bank tokens cannot be read without it.

## Figures look wrong

1. **Owner's yes needed.** Compare one account with the bank's own site. Find the first day that differs.
2. **Owner's yes needed.** Open Settings, Activity. It lists what syncs, rules, agents and people changed.
3. If one change did it, **Owner's yes needed**, undo it there. Syncs are undone newest first and pause the bank. Undo skips rows edited since. Fix those by hand.
4. If a release did it, roll back the app. The data is fine when only the arithmetic changed.
5. If a release damaged rows, go to the app and database rollback.
6. If a sync, rule or agent damaged rows that Activity cannot undo, fix them by hand. A database restore is the last resort. Its point is just before that change in Activity, and it also drops every later edit.

To investigate away from production, save a copy. **Owner's yes needed.** It holds real data, so it goes in `private/`, which git ignores. Other requests wait while it runs.

```bash
mkdir -p ../../private/investigate
w d1 export finances --remote --output ../../private/investigate/copy.sql
```

To open it, run the first drill block from the repo root with its first line changed to `export DRILL="$PWD/private/investigate"`. Then load the copy into the empty database. Skip the migrations and the seed. Delete the folder when done.

```bash
d1 execute DB --file "$DRILL/copy.sql"
```

SQL totals are not the app's figures. Those come from `packages/core`.

## Bad deploy, app alone

Use this when every release since the good one only added to the database, or changed nothing in it. A failed deploy's log line says `worker only` in that case, or `nothing` when there is nothing to roll back. Otherwise check all their new migrations at once. This is local. `<good-tag>` is the last good release and `<bad-sha>` is the newest bad one.

```bash
npx -y -p "node@$(cat ../../.nvmrc)" -- node ../../scripts/migration-effect.ts $(git diff --relative --name-only --diff-filter=A <good-tag> <bad-sha> -- migrations)
```

`adds` means the app goes back alone. `changes` means use the next section. So does a good release older than commit `6b05a358`, which answers 500 on Activity and undo.

A failed deploy prints what to do. If it says the release did not replace the app, leave the app alone. Otherwise it names the version that was live before it. **Owner's yes needed** to run that command. If it could not read the live version, run it only if the app is no longer that version. After a failed deploy, do what it printed and skip steps 1 and 2.

For a bad release that deployed without failing, follow these.

1. **Owner's yes needed.** `w deployments list`
2. If the live version is already the last good tag's, stop. Otherwise, **Owner's yes needed**, `w rollback <version-id>` with that tag's version.
3. **Owner's yes needed.** Open the app, Activity and one bank row.

The database stays. Nothing written since is lost.

## Release stops on the live version

`deploy.sh` stops before any change when the newest `deploy-*` tag did not make the live version. The daily release stops too. A rollback, a secret change, a dashboard edit, a release from somewhere without its tag, or a failed release that was never rolled back can cause it.

1. Find out why. **Owner's yes needed.** `w deployments list`, then compare with the tags above.
2. After a rollback, put the fix or revert on `main` first. A release before that puts the bad code back.
3. Only once the reason is known, **Owner's yes needed**, run from the repo root with the version it named.

```bash
OVER_LIVE=<live version> npm run deploy
```

It accepts only the version that is live. When no tag made that version, a failed release says to restore the database, even with no new migrations. A needless restore loses writes. Before restoring, check the new migrations as above and find out how old the live version is. Both must allow keeping the database.

## Bad migration, app and database together

This loses everything written after the restore point.

1. Stop the release coming back. Pause any scheduled deploy now.
2. **Owner's yes needed.** Roll back the app as above, so the bad code stops writing.
3. **Owner's yes needed.** Export a copy as above. It keeps the rows you are about to lose.
4. Take the restore point from the deploy log. Use the line for the first bad release, not the newest line. Without a log, **Owner's yes needed**, ask for a time well before that release's tag time.

```bash
w d1 time-travel info finances --timestamp=<UTC time, like 2026-01-02T03:04:05Z>
```

5. **Owner's yes needed.** Restore. It overwrites the database in place and cancels running requests.

```bash
w d1 time-travel restore finances --bookmark=<bookmark>
```

Keep the bookmark the restore prints. Restoring to it undoes the restore. Time Travel reaches back 30 days on the paid plan and 7 on the free plan.

Revert the bad change on `main` before the next deploy. The restore also forgets that its migration ran, so the next deploy would run it again.

Then check these. **Owner's yes needed** for each.

- A bank linked after the restore point is gone from the database but may still exist at Plaid. Look in the Plaid dashboard.
- A bank removed after the restore point is back with a dead token. Remove it again.
- Banks fetch again from the older position on the next sync. Look for doubled rows.
- Agent sign ins live in KV, which is not restored. Reconnect an agent that fails.

## Restore drill, local only

Rehearses export, damage and reload with made up rows. It uses its own config in a temporary folder, so it never reads your dev database. The database id is fake and every command says `--local`. Time Travel has no part in it, because it only works on the real database.

Run from the repo root after `npm ci`.

```bash
export DRILL="$(mktemp -d)"
cat > "$DRILL/wrangler.json" <<JSON
{
  "name": "drill",
  "compatibility_date": "2026-12-01",
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "drill",
      "database_id": "00000000-0000-0000-0000-000000000000",
      "migrations_dir": "$PWD/apps/api/migrations"
    }
  ]
}
JSON
d1() { npx -y -p "node@$(cat .nvmrc)" -- npx wrangler d1 "$@" --config "$DRILL/wrangler.json" --local; }
```

Build the database and add rows.

```bash
d1 migrations apply DB
cat > "$DRILL/seed.sql" <<'SQL'
INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at)
VALUES ('a1', 'demo', 'x1', 'Drill Checking', 'Drill Bank', 'depository', 'checking', 10000, '2026-01-02T00:00:00Z');
INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
VALUES ('c1', 'Drill Food', 'Drill', 'expense', NULL, 0, 'x', 0);
INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, notes, pending, reviewed)
VALUES ('t1', 'a1', '2026-01-02', -100, 'Drill Shop', 'DRILL', 'c1', '', 0, 1),
       ('t2', 'a1', '2026-01-02', -100, 'Drill Shop', 'DRILL', 'c1', '', 0, 0);
SQL
d1 execute DB --file "$DRILL/seed.sql"
```

Check, back up, break, check again. The second check shows `-400`.

```bash
check() { d1 execute DB --command "SELECT COUNT(*) AS n, SUM(amount_cents) AS cents, (SELECT COUNT(*) FROM sqlite_master) AS objects FROM transactions"; }
check
d1 export DB --output "$DRILL/backup.sql"
d1 execute DB --command "UPDATE transactions SET amount_cents = amount_cents * 2; DROP TABLE insights"
check
```

Throw the database away, reload the backup and compare. The third check matches the first, and `diff` prints `DRILL PASSED`.

```bash
rm -rf "$DRILL/.wrangler"
d1 execute DB --file "$DRILL/backup.sql"
check
d1 export DB --output "$DRILL/restored.sql"
diff <(sort "$DRILL/backup.sql") <(sort "$DRILL/restored.sql") && echo "DRILL PASSED"
d1 migrations list DB
rm -rf "$DRILL"
```
