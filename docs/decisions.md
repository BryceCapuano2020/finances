# Product decisions

The owner's answers, in order. Anything not listed here is still open, and gets asked before it is built in.

| Date | Topic | Decision |
|---|---|---|
| 2026-12-11 | Aggregator | Keep Monarch for now, behind an adapter. Replacing it is a later decision. |
| 2026-12-11 | Hosting | Cloudflare, on the $5 Workers plan |
| 2026-12-11 | Surface | Web first, then native iOS |
| 2026-12-11 | LLM runner | Claude API key, called from Cloudflare. Not the Max subscription. |
| 2026-12-11 | Access | Cloudflare Access in front of the whole app, limited to the owner |
| 2026-12-11 | Sleeve account | A new Alpaca Roth or Traditional IRA |
| 2026-12-11 | Execution | The owner approves each batch, then the app places the orders through Alpaca |
| 2026-12-11 | v1 screens | All four groups: Dashboard and Transactions, Budget (Fixed/Flex), Recurring and Cash Flow, Accounts/Net worth and Goals |
| 2026-12-11 | Look | Monarch's structure in a darker, denser theme, closer to a trading terminal |
| 2026-12-11 | Data | Keep our own copy in D1, synced from Monarch on a schedule |
| 2026-12-11 | Edits | Edits stay in our app. Nothing writes back to Monarch. |
| 2026-12-11 | LLM budget | $25/month hard cap. LLM jobs stop when it's reached. |
| 2026-12-11 | Delivery | An in-app feed, plus push notifications for time-sensitive items (now APNs, see Push) |
| 2026-12-11 | Sleeve start | Run virattt/ai-hedge-fund on Alpaca paper for 6 months as the baseline, with a weekly rebalance scored against SPY |
| 2026-12-11 | Baseline runtime | A weekly GitHub Actions cron runs the Python project and pushes results to the API Worker |
| 2026-12-11 | Repo | Private repo `finances`, a TypeScript monorepo. CI with preview deploys, conventional commits and Release Please. No branch protection on the Free plan, so merges go through a script that checks status first. |
| 2026-12-11 | Insights v1 | Budget drift, cash and savings, data hygiene. Recurring and subscription insights are not in v1. |
| 2026-12-11 | Monarch sync | The official MCP server over OAuth, with the Worker as the MCP client |
| 2026-12-11 | Hidden accounts | SnapTrade Personal for brokerage accounts the connector hides |
| 2026-12-11 | v1 done | A daily driver: checked every day instead of Monarch |
| 2026-12-11 | Phone | A native SwiftUI iOS app, started after web v1 lands |
| 2026-12-11 | Web role | Desktop-first. Phone width only needs to stay usable. |
| 2026-12-11 | iOS auth | A Cloudflare Access service token in the iOS Keychain |
| 2026-12-11 | Push | APNs on iOS only. No web push. |
| 2026-12-11 | Baseline data | No paid data plan. financialdatasets.ai has no free tier, so swap ai-hedge-fund's data layer for free sources: SEC EDGAR, plus Alpaca prices and news. |
| 2026-12-11 | LLM use | The paper trader is the only Claude caller in v1 |
| 2026-12-11 | Aggregator (revised) | Replace Monarch with Plaid as the only source. Monarch's categories, rules, budget and goals get imported once, then budgets, goals and categorization live in our app. Monarch code is removed once Plaid sync is live. |
| 2026-12-11 | Monarch off | Keep the Monarch code but switch it off with `MONARCH_ENABLED` (default off). Data comes from a one-time Monarch snapshot until Plaid production is live. |
| 2026-12-11 | Robo investing | Removed completely. The work is saved locally on the `archive/robo-investing` branch and in `~/PersonalProjects/Finances-archive/`. |
| 2026-12-11 | Net worth backfill | Backfill accounts from before they connected so the chart is smooth: cash and card balances are rebuilt backward from transactions, and investments, loans and anything older than the first transaction carry the first known balance flat. Backfill never reaches before the Monarch-to-Plaid switch, since Monarch's history already covers every account. A chart toggle, "Include accounts before they connected", defaults to on. Off shows the raw history. |
| 2026-12-11 | LLM cap | One shared spend ledger in D1. Every Claude call records its cost and checks the month's $25 total first. |

## Effects on the research recommendations

- Storage is Cloudflare D1, which is SQLite at the edge, plus R2 for raw snapshots. It is not local SQLite.
- The research suggested running `claude -p` on the Max plan. That is replaced by API calls from Workers, with prompt caching and a monthly spend cap.
- Alpaca serves as both the paper account and the live IRA. SnapTrade is still an option for reading holdings at other brokers.

## Open

- How the Worker stores and refreshes Monarch's MCP OAuth tokens
- SnapTrade setup for the accounts Finicity hides
- The live sleeve size and guardrail numbers, decided after the paper period
- The accent color and the dark palette, to be shown as a preview before any UI work
