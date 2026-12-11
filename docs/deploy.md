# Deploy

One Worker named `finances` serves the API and the built web app from the same origin. The URL is https://finances.nutritioncoachapp.workers.dev.

## Release

```bash
npm run deploy
```

This builds the web app, applies D1 migrations remotely, then deploys the Worker. Production deploys run by hand. Pull requests get preview versions.

## Access

Every route except `/health` and the static app requires a Cloudflare Access JWT. Until `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` are set, the API answers 503. `/api/baseline/*` and `/api/llm/budget` also accept `Authorization: Bearer $BASELINE_TOKEN` for the weekly runner.

## Secrets

| Name | Where | Purpose |
|---|---|---|
| `BASELINE_TOKEN` | Worker and GitHub | Machine auth for the paper runner |
| `API_URL` | GitHub | The runner's API base |
| `SNAPTRADE_CLIENT_ID`, `SNAPTRADE_CONSUMER_KEY` | Worker | SnapTrade Personal keys |
| `ALPACA_API_KEY_ID`, `ALPACA_API_SECRET_KEY`, `ANTHROPIC_API_KEY`, `SEC_USER_AGENT` | GitHub | Paper runner |

## Local

Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars`. Run `npx wrangler dev` in `apps/api` and `npm run dev -w @finances/web`.
