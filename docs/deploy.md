# Deploy

One Worker named `finances` serves the API and the built web app from the same origin. The URL is https://finances.nutritioncoachapp.workers.dev.

## Release

```bash
npm run deploy
```

This builds the web app, applies D1 migrations remotely, then deploys the Worker. Production deploys run by hand. Pull requests get preview versions.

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
