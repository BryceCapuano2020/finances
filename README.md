# Ingot

A personal finance app I use every day with my own banks. It syncs through Plaid, sorts the spending, plans the month and tracks net worth. AI agents can work in it too. Their edits are logged and can be undone.

**[Try the demo](https://brycecapuano2020.github.io/ingot/demo/?demo=tour)**. It is the same code as the live app, on made-up data.

![Spending in December, with the plan, the projection and a calendar of days](docs/images/overview.webp)

## What it does

| | |
|---|---|
| **Spending** | The month so far against the plan and a usual month, by day, week, month or year |
| **Cash flow** | Where income goes, as a Sankey chart |
| **Transactions** | Search, split, tag, edit in bulk, and rules that sort new charges |
| **Review** | New charges one at a time, by keyboard |
| **Budget** | Fixed bills, flexible spending and yearly costs |
| **Wealth** | Net worth over time, holdings, and returns next to the S&P 500 |
| **Activity** | Changes by people, rules, banks and agents, with Undo for edits and for each bank's latest sync |

| Cash flow | Wealth |
|---|---|
| ![Income flowing into categories and savings](docs/images/cashflow.webp) | ![Net worth split into cash, investments and debt](docs/images/wealth.webp) |

## Agents

An MCP server gives an assistant the same reach as the screens. It has 54 tools. An agent can read figures, sort charges and plan a budget. It cannot connect a bank or delete all data.

- Each agent has its own access, limited by account and by rows changed a day.
- Changes can be previewed first, and one Undo takes back a session's edits. A few bank repair steps can't be undone.
- An agent reads its figures from the same code as the screens, so the two agree.

![Activity, with two changes by Claude that can be undone together](docs/images/activity.webp)

## How it is built

| | |
|---|---|
| `packages/core` | Pure TypeScript. Every figure in the app is computed here, in integer cents |
| `packages/views` | What each screen shows, shared by the web and iPhone apps |
| `apps/api` | Hono on Cloudflare Workers, with a D1 database, Plaid and the MCP server |
| `apps/web` | React and Vite |
| `apps/ios` | SwiftUI on the shared core. In progress |

Decisions are written down in [`docs/decisions`](docs/decisions) and the main design in [ADR 0001](docs/adr/0001-objects-commands-and-agents.md).

## How it was made

AI agents wrote the code. I decided what to make and set up how the work gets checked. [This page](https://brycecapuano2020.github.io/ingot/how/) has a diagram and what went wrong.

1. An agent writes the change and opens a pull request. It is told to stay away from the hidden tests.
2. A second agent, which did not write the change, tries to break it and runs the hidden tests. This review started on December 16, after about 390 changes.
3. The change is tested again, merged with everything else that is ready.
4. Before a release, the full suite runs on the exact version that would go live. I can overrule it, and I have a few times. It once stopped a release because a search took 0.18 seconds, and the limit is 0.15.

From December 11 to 27, 2026:

| | |
|---|---|
| Pull requests merged | 1,036 |
| Versions checked by a second agent or the merge test | 1,037 |
| Versions that did not pass | 247 |
| Releases | 29 |
| App code and test code | 98,000 and 155,000 lines of TypeScript |

The 247 were not all bugs. Some conflicted with newer code, and some failed because of a problem with the tests.

## Run it

Requires Node 24.

```bash
npm install
npm run dev -w @finances/web
```

Open `http://localhost:5173/?demo`. The demo needs no account and no server.

`npm run check` runs lint, types, tests and the build.
