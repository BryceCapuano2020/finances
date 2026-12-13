# Deploy

One Worker named `finances` serves the API and the built web app from the same origin. The URL is https://finances.nutritioncoachapp.workers.dev.

## Release

```bash
npm run deploy
```

This runs `scripts/deploy.sh` from the repo root. Production deploys run by hand, and each one needs the owner's yes.

The script does these steps in order.

1. Refuses unless the working tree is clean and HEAD is `origin/main`.
2. Runs `npm ci` and `npm run check` on the pinned Node version.
3. Lists the migrations not yet applied and waits for a typed `yes`. `--yes` skips the prompt.
4. Records a D1 restore point and appends it with the sha and UTC time to `deploy-log.txt` in the git common dir.
5. Applies migrations, builds the web app and runs `wrangler deploy`.
6. Confirms the new version is live and that the Worker answers the public webhook path with a 4xx. Every other path sits behind Access and returns a login redirect. If any step after the restore point fails, it prints the rollback commands and exits 1.
7. Tags the commit `deploy-<UTC yyyymmdd-HHMM>-<shortsha>` and pushes only that tag.

`npm run deploy -- --dry-run` runs steps 1 and 2 and prints the remote commands without running any of them. Pull requests get preview versions.

## Migrations

A migration must work with the previous Worker, because the old code serves traffic until the new one is live and rollback returns to it. Add columns and tables freely. Drop or rename a column or table only one release after the code stops using it.

## Rollback

```bash
cd apps/api
npx wrangler rollback
npx wrangler d1 time-travel restore finances --bookmark=<bookmark>
```

The first command returns the Worker to the previous version. The second restores the database to the restore point the deploy printed and logged. Restoring loses writes made after that point.

## Access

Every route except `/health` and the static app requires a Cloudflare Access JWT. Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, the API answers 503.

## Previews

Pull requests upload to a separate Worker, `finances-preview`, with its own empty D1 and no Plaid or SnapTrade secrets. Its API answers 503 because Access is not configured there, so previews are for the UI with `?demo`. Production has `preview_urls` off.

## Access and the webhook

Cloudflare Access protects every path of the production Worker, limited to members of the Cloudflare account. A separate Access app bypasses exactly `/webhooks/plaid`, and the Worker verifies Plaid's signature there. Every route is listed in `run_worker_first` so the Worker, not the static assets, answers it (a test enforces this).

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
| `SNAPTRADE_CLIENT_ID`, `SNAPTRADE_CONSUMER_KEY` | Worker | SnapTrade Personal keys |

## Local

Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`. Run `npx wrangler dev` in `apps/api` and `npm run dev -w @finances/web`.
