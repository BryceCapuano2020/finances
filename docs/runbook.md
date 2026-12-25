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

## Alerts

An alert is one `alert.raised` line in Workers Logs and one `console.error` named `alert:<kind>`. It is raised once. It stays open in the `check_alerts` table until a later check finds the cause gone.

Each **Look** below is a read-only query in [metrics.md](metrics.md#checks-and-alerts). **Owner's yes needed** to run one, and for anything that changes the app.

| Alert | Means | Look | Do | Leave it when |
|---|---|---|---|---|
| `item_error` | A live bank connection reports an error. | Bank errors | Follow [Bank sync fails](#bank-sync-fails). | The bank or Plaid is down. It clears after the first good sync. |
| `sync_stale` | A live bank with no error has not synced for more than a day. A new bank counts from when it was linked. | Quiet banks | **Owner's yes needed.** Ask an agent to run `sync_now`. Then read Workers Logs for `webhook.received` and `cron.run`. | The next cron run is due within six hours and the bank is only a little late. |
| `sync_failed` | The latest sync from one source failed in the last day. The subject `job` means the whole scheduled sync threw. | Sync runs | Read the error. Then follow [Bank sync fails](#bank-sync-fails). If it started with a release, roll back the app. | One failure, and the next cron run succeeds. |
| `tie_out` | A cash or card balance moved by an amount its transactions do not explain, on more than one day. | Open alerts, then Balance moves | Compare the account with the bank's own site. Follow [Figures look wrong](#figures-look-wrong). | The bank matches the app today. Banks sometimes post a balance days before its rows. |
| `duplicates` | An account has rows from the last 30 days that are surely the same money twice. | Open alerts, then Repeated amounts | Open Settings, Connections, Duplicates. **Owner's yes needed** to merge a pair. Activity can undo it. | Both charges are real, such as two equal purchases on one day. |

Checks of balances and duplicates run once a day, on the first cron run after midnight in the app's time zone. A fixed cause can take a day to clear. A line `daily checks failed` in the logs means a check did not run, so silence that day proves nothing.

Pausing or removing a bank closes its alerts. An alert already stuck that way closes on the next run.

## Check the open paths

Run these from a machine that is not signed in. They only read, and need no key. `APP` is the app's address. [deploy.md](deploy.md#access-and-the-webhook) says why each path is open or closed.

```bash
APP=https://ingot.example.com
for p in /mcp /oauth/token /oauth/register /.well-known/oauth-authorization-server /.well-known/oauth-protected-resource/mcp /oauth/authorize /api/accounts; do
  curl -s -o /dev/null -w "$p %{http_code} %{redirect_url}\n" "$APP$p"
done
```

| Path | Expect |
|---|---|
| `/mcp` | 401 |
| `/oauth/token`, `/oauth/register` | 405 |
| both `/.well-known` paths | 200 |
| `/oauth/authorize`, `/api/accounts` | 302 to `cloudflareaccess.com` |

A 302 on one of the first three rows means its bypass is gone and assistants cannot connect. Anything but the sign-in redirect on the last row is an incident. **Owner's yes needed** to change Access.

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

To open the copy, load it into an empty local database. Run this from the repo root. Delete the folder when done.

```bash
export COPY="$PWD/private/investigate"
cat > "$COPY/wrangler.json" <<JSON
{
  "name": "investigate",
  "compatibility_date": "2026-12-01",
  "d1_databases": [
    { "binding": "DB", "database_name": "investigate", "database_id": "00000000-0000-0000-0000-000000000000" }
  ]
}
JSON
npx -y -p "node@$(cat .nvmrc)" -- npx wrangler d1 execute DB --config "$COPY/wrangler.json" --local --file "$COPY/copy.sql"
```

A copy with a very long text value, or with a zero byte in text, does not load this way. Stored values today are far shorter than that limit.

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
4. Take the restore point from the deploy log. `deploy.sh` also prints it as `Restore point:`. Use the line for the first bad release, not the newest line. Without a log, **Owner's yes needed**, ask for a time well before that release's tag time.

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

## Delete all data

Settings, Data, Delete all data. Only the signed-in person can run it.

- "Delete not finished" means a run stopped part way. Press Finish delete. Every step can run again.
- While rows are being deleted the app refuses other changes and skips syncs.
- Before the first real use, find the restore point: run `w d1 time-travel info finances` and keep the bookmark it prints. Restore with the steps above.
- The delete goes on if the tab is closed, but Cloudflare can stop it about 30 seconds later. A new try takes over a delete that died after one minute. Until then it says the app is busy. A delete that was taken over can no longer write.
- A sign-in that the store still lists after a delete is cleared by the scheduled run, every 6 hours, while no assistant is connected.
- It waits for a running sync. A sync that died is ignored after 20 minutes.
- A run that died while unlinking leaves every row. Syncs start again by themselves within 20 minutes. A run that died while deleting keeps syncs off until Finish delete works, which can take 20 minutes.
- A bank Plaid did not answer for in 15 seconds counts as refused. Its token stays.
- A bank Plaid would not unlink can be left linked. Its token is gone, so remove it at my.plaid.com.
- Cloudflare keeps database history (Time Travel) for up to 30 days, so the old state can still be restored for that long. Workers Logs and analytics hold no names or amounts and expire on their own.

## Restore drill, local only

```bash
npx -y -p node@24 -- apps/api/scripts/restore-drill.sh
```

It runs every night, and a failure holds the release. To run it by hand, do it after `npm ci`. It takes under a minute on an idle machine. It takes no arguments and never touches a remote database or a token.

It builds a throwaway database from every migration and fills every table and column with made up rows. It records a count and a checksum for each table. It exports, damages the rows, loads the export into a second empty database and compares. Any difference fails it. A new table or column fails it until `restore-drill-seed.sql` has a value for it.

It proves that an export of this schema loads again with the same values, row order and schema. It does not prove that Time Travel works, because that exists only on the real database. It does not prove that a copy of the real data loads. Row ids are numbered afresh by a load, so only their order is compared.
