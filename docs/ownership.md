# Ownership

Each workstream owns only its paths. Shared files belong to the lead, so a change to one goes through the lead.

| Workstream | Owns | Implements |
|---|---|---|
| Lead | `packages/core/src/{domain,ports,money,index}.ts`, `apps/api/src/{index,env,sync,access}.ts`, `apps/api/wrangler.jsonc`, `apps/api/migrations/000x_*`, `apps/api/test/d1.ts`, `.github/workflows/{ci,pr-title,release,preview}.yml`, root config, `docs/` | Contract, wiring, CI |
| Ledger | `apps/api/src/db/ledger*.ts`, `apps/api/src/routes/ledger*.ts`, `apps/api/migrations/01xx_*` | `d1Ledger`, the read API for the web app |
| Monarch | `apps/api/src/sources/monarch/**`, `apps/api/migrations/02xx_*` | MCP OAuth, `monarchSource`, `monarchAuthRoutes` |
| SnapTrade | `apps/api/src/sources/snaptrade/**`, `apps/api/migrations/03xx_*` | `snaptradeSource`, `snaptradeAuthRoutes` |
| Insights | `packages/core/src/insights/**`, `packages/core/src/categorize/**`, `packages/core/src/networth/**` | `runDetectors`, the detectors, and `categorize` |
| Flows | `packages/core/src/flows/**` | `netTransactions`, transfer pairing, payback suggestions, cash flow totals |
| Budget | `packages/core/src/budget/**`, `packages/core/src/autobudget/**` | Normals, drift, pace, savings target, sinking funds, auto-budget |
| Prices | `apps/api/src/sources/tiingo/**`, `apps/api/migrations/06xx_*` | Daily SPY closes from Tiingo |
| Investments | `packages/core/src/investments/**` | Time-weighted return and benchmark |
| Plaid | `apps/api/src/sources/plaid/**`, `apps/api/migrations/05xx_*`, `apps/api/test/plaid/**` | Link, token storage, `plaidSource`, the webhook |
| Web | `apps/web/**` | UI, after the design preview is approved |
| Bridge | `packages/bridge/**` | The facade over core for iOS, the `shared.js` bundle and golden fixtures |
| iOS | `apps/ios/**` | FinancesKit and the SwiftUI app, after the design preview is approved |

## Rules

- Never edit another workstream's paths. If the contract needs a change, stop and say so in the PR.
- New environment variables are declared by the lead in `env.ts`. List the ones you need in your PR.
- Tests go next to the code, synthetic data only. DB tests use `testD1()` from `apps/api/test/d1.ts`.
