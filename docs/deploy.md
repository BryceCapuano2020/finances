# Deploy

One Worker named `finances` serves the API and the built web app from the same origin. The URL is https://finances.nutritioncoachapp.workers.dev.

## Release

```bash
npm run deploy
```

This runs `scripts/deploy.sh` from the repo root. The daily deploy at 7 AM goes out without asking when the nightly tests pass. Any other production deploy runs by hand and needs the owner's yes.

The script does these steps in order.

1. Refuses unless the working tree is clean and HEAD is `origin/main`.
2. Runs `npm ci` and `npm run check` on the pinned Node version.
3. Reads the live version. Stops if it cannot, or if the newest `deploy-*` tag did not make that version, as after a rollback. After checking why, run it with `OVER_LIVE=<that version>`. Then lists the migrations not yet applied, says what a failed deploy would roll back, and waits for a typed `yes`. `--yes` skips the prompt.
4. Records a D1 restore point and appends it with the sha and UTC time to `deploy-log.txt` in the git common dir.
5. Applies migrations, builds the web app and runs `wrangler deploy`.
6. Confirms the new version is live and that the Worker answers the public webhook path with a 4xx. Every other path sits behind Access and returns a login redirect. If any step after the restore point fails, it prints the rollback commands for what changed, logs them with the reason and exits 1.
7. Tags the commit `deploy-<UTC yyyymmdd-HHMM>-<shortsha>` and pushes only that tag.

`npm run deploy -- --dry-run` runs steps 1 and 2 and prints the remote commands without running any of them. Pull requests get preview versions.

## Migrations

A migration must work with the previous Worker, because the old code serves traffic until the new one is live and rollback returns to it. Add columns and tables freely. Drop or rename a column or table only one release after the code stops using it.

## Rollback

For an incident, start at [runbook.md](runbook.md).

`scripts/migration-effect.ts` reads the pending migrations and decides. The owner approved this on 2026-12-21.

- When they only add tables, columns, indexes or triggers that fill a table from the same release, only the Worker goes back. The database keeps everything written since.
- When one changes or removes existing data, or the script does not recognize a statement, both go back. Restoring loses writes made after the restore point.
- When the live version predates the commit in `reader_fix`, or no deploy tag names it, both go back too. That version answers 500 on Activity and undo once the change log has rows for a table it does not know.

A failed deploy prints the commands for its case. The Worker goes back only if it was replaced, to the version named:

```bash
cd apps/api
npx wrangler rollback <version>
```

The database goes back only when the output says `worker and database` or `database`:

```bash
npx wrangler d1 time-travel restore finances --bookmark=<bookmark>
```

## Access

The app's own routes require a Cloudflare Access JWT. `/health`, the static app, the Plaid webhook and the agent paths below do not. Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, the API answers 503.

## Previews

Pull requests upload to a separate Worker, `finances-preview`, with its own empty D1 and no Plaid secrets. Its API answers 503 because Access is not configured there, so previews are for the UI with `?demo`. Production has `preview_urls` off.

## Access and the webhook

Cloudflare Access protects the production Worker, limited to members of the Cloudflare account. Some paths bypass it because their callers cannot sign in to it. The Worker checks each one itself.

| Open path | Why it is open | What the Worker checks |
|---|---|---|
| `/webhooks/plaid` | Plaid calls it from its servers. | Plaid's signature. |
| `/mcp` | An assistant calls it from its own servers. | An OAuth access token. |
| `/oauth/token` | The assistant trades a code for a token. | The code, its PKCE verifier or the refresh token. |
| `/oauth/register` | The assistant registers itself before asking. | Nothing. A registration grants nothing. |
| `/.well-known/oauth-*` | The assistant reads where to sign in. | Public addresses only. |

`/oauth/authorize` and `/api/*` stay behind Access, so only a signed-in person can approve a connection. Anyone can register a client and send a link to the approval page, so allow only a connection you started. The bypasses are set in the Cloudflare dashboard. [The runbook](runbook.md#check-the-open-paths) checks them from outside.

Every route is listed in `run_worker_first` so the Worker, not the static assets, answers it (a test enforces this).

## Plaid product plan

Plaid bills a subscription for each product on each item, whether or not it is called. Every item gets only what it needs.

| Item | Link products | Calls | Never |
|---|---|---|---|
| Bank or card | `transactions` | `/accounts/get`, `/transactions/sync` | holdings, investment transactions |
| Investment institution | `investments` | `/accounts/get`, `/investments/holdings/get`, `/investments/transactions/get` | `/transactions/sync` |
| Any item | `additional_consented_products: ["liabilities"]`, never called | | `optional_products`, `required_if_supported_products`, `/accounts/balance/get`, refresh endpoints, `/transactions/recurring/get` |

The link-token route takes `kind` (`banking` or `investments`, default `banking`). The sync reads each item's products once from `/item/get` and stores them. A dead item is removed with `POST /api/plaid/items/:id/remove`, which also removes its accounts. Reconnecting uses Link update mode only.

## Secrets

| Name | Where | Purpose |
|---|---|---|
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV`, `PLAID_TOKEN_KEY` | Worker | Plaid keys and the token encryption key. Make the key with `openssl rand -base64 32`. |

## Local

Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`. Run `npx wrangler dev` in `apps/api` and `npm run dev -w @finances/web`.
