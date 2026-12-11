# Ownership

Each workstream owns only its paths. Shared files belong to the lead, so a change to one goes through the lead.

| Workstream | Owns | Implements |
|---|---|---|
| Lead | `packages/core/src/{domain,ports,money,index}.ts`, `apps/api/src/{index,env,sync,access}.ts`, `apps/api/wrangler.jsonc`, `apps/api/src/db/spend.ts`, `apps/api/src/routes/llm.ts`, `packages/core/src/llm-budget.ts`, `apps/api/migrations/000x_*`, `apps/api/test/d1.ts`, `.github/workflows/{ci,pr-title,release,preview}.yml`, root config, `docs/` | Contract, wiring, CI |
| Ledger | `apps/api/src/db/ledger*.ts`, `apps/api/src/routes/ledger*.ts`, `apps/api/migrations/01xx_*` | `d1Ledger`, the read API for the web app |
| Monarch | `apps/api/src/sources/monarch/**`, `apps/api/migrations/02xx_*` | MCP OAuth, `monarchSource`, `monarchAuthRoutes` |
| SnapTrade | `apps/api/src/sources/snaptrade/**`, `apps/api/migrations/03xx_*` | `snaptradeSource`, `snaptradeAuthRoutes` |
| Insights | `packages/core/src/insights/**`, `packages/core/src/categorize/**`, `packages/core/src/budget/**` | `runDetectors`, the detectors, and `categorize` |
| Plaid | `apps/api/src/sources/plaid/**`, `apps/api/migrations/05xx_*`, `apps/api/test/plaid/**` | Link, token storage, `plaidSource`, the webhook |
| Baseline | `baseline/**`, `apps/api/src/db/baseline*.ts`, `apps/api/src/routes/baseline*.ts`, `.github/workflows/baseline.yml`, `apps/api/migrations/04xx_*` | Paper trading runner, `d1Baseline`, `baselineRoutes` |
| Web | `apps/web/**` | UI, after the design preview is approved |

## Rules

- Never edit another workstream's paths. If the contract needs a change, stop and say so in the PR.
- New environment variables are declared by the lead in `env.ts`. List the ones you need in your PR.
- Tests go next to the code, synthetic data only. DB tests use `testD1()` from `apps/api/test/d1.ts`.
