# Incident runbook

[deploy.md](deploy.md) says how a release works. [The rollback decision](decisions/2026-12-21-rollback-keeps-data.md) says when the database goes back.

Every step marked **Owner's yes needed** touches production, reads included. Ask each time.

## First

Write down the UTC time and what looks wrong. Find the last release. These two commands are local.

```bash
tail -n 5 "$(git rev-parse --git-common-dir)/deploy-log.txt"
git tag -l 'deploy-*' -n1 --sort=-creatordate | head -n 5
```

A log line holds the time, the commit and the database restore point. A tag line holds the app version. The log is on the Mac that deployed.

Production commands below run from `apps/api` after this line.

```bash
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
| Status `paused` | An undone sync pauses the bank. **Owner's yes needed.** Resume brings the undone rows back. |
| Every bank fails since a release | Roll back the app, below. |
| Every bank fails with no release | Check Plaid's status page and wait. The next cron retries. |

Do not change `PLAID_TOKEN_KEY`. Stored bank tokens cannot be read without it.

## Figures look wrong

1. **Owner's yes needed.** Compare one account with the bank's own site. Find the first day that differs.
2. **Owner's yes needed.** Open Settings, Activity. It lists what syncs, rules, agents and people changed.
3. If one change did it, **Owner's yes needed**, undo it there. Syncs are undone newest first and pause the bank.
4. If a release did it, roll back the app. The data is fine when only the arithmetic changed.
5. If rows are wrong and Activity cannot undo them, go to the app and database rollback.

To investigate away from production, save a copy. **Owner's yes needed.** It holds real data, so it goes in `private/`. Other requests wait while it runs.

```bash
w d1 export finances --remote --output "../../private/incident-$(date -u +%Y%m%d-%H%M).sql"
```

Load it with the drill below, in place of `backup.sql`. SQL totals are not the app's figures. Those come from `packages/core`.

## Bad deploy, app alone

Use this when the release only added to the database, or changed nothing in it. The deploy log says `worker only` for a failed deploy. For a release that succeeded, check its new migration files yourself. This is local.

```bash
npx -y -p "node@$(cat ../../.nvmrc)" -- node ../../scripts/migration-effect.ts migrations/<file>.sql
```

`adds` means the app goes back alone. `changes` means use the next section. So does a target older than commit `6b05a358`, which answers 500 on Activity and undo.

1. **Owner's yes needed.** `w deployments list`
2. **Owner's yes needed.** `w rollback <version-id>` with the version from the last good tag.
3. **Owner's yes needed.** Open the app, Activity and one bank row.

The database stays. Nothing written since is lost.

Before the next release, know that `deploy.sh` takes the newest `deploy-*` tag as the live version. After a rollback that is wrong. Check its "roll back" line by hand.

## Bad migration, app and database together

This loses everything written after the restore point.

1. **Owner's yes needed.** Roll back the app as above, so the bad code stops writing.
2. **Owner's yes needed.** Export a copy as above. It keeps the rows you are about to lose.
3. Take the restore point from the deploy log. Without one, **Owner's yes needed**, ask for the point just before the release.

```bash
w d1 time-travel info finances --timestamp=<UTC time, like 2026-01-02T03:04:05Z>
```

4. **Owner's yes needed.** Restore. It overwrites the database in place and cancels running requests.

```bash
w d1 time-travel restore finances --bookmark=<bookmark>
```

Keep the bookmark the restore prints. Restoring to it undoes the restore. Time Travel reaches back 30 days on the paid plan and 7 on the free plan.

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
