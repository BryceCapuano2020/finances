# ADR 0001. Objects, commands and agents

Status: accepted, 2026-12-14.

## Context

The MCP server gives a user's agent read and write access to the ledger. People, rules, sync and agents will all change the same rows. The owner asked for strong code fundamentals under that design.

Today each object is described several times. API parsing, the change log, web forms and the iOS models each keep their own field list. Writes are SQL spread over eight files. A figure can be computed in core and again on a screen. Prose rules do not stop any of that from drifting.

## Decision

Every rule below is held by a check that fails `npm run check` or the Playwright run in `scripts/merge-pr.sh`. A rule with no check yet says which PR brings it. Checks that scan the code live in `apps/api/test/arch/`, because tests need no gate file change.

Where today's code breaks a rule, the check carries a burn-down list. A list may only shrink. Each entry pins a count, so a listed file that gains a write also fails. When a file is fixed, its entry must be lowered or deleted, or the check fails.

### 1. One definition per object

Transaction, merchant, category, account, goal and rule are each defined once in `packages/core/src/objects/`. A definition lists every property with its column, kind, whether it is editable, and its relation target. The preferences object is built from the registry in `packages/core/src/preferences/`, so each preference is one editable property. API parsing, MCP tool schemas, web forms and iOS models derive from these definitions.

The definitions stay plain TypeScript with no dependency. Core is bundled into the iOS app through `packages/bridge`, so every dependency ships to the phone. A definition also needs metadata that zod lacks, so zod would need a wrapper anyway. `validatePatch` and `patchSchema` cover the 13 property kinds in about 110 lines, and `patchSchema` emits JSON Schema for MCP. Adding zod would also change `package.json` and the lock file. We revisit this if nested shapes such as rule criteria outgrow the kinds.

| Check | File |
|---|---|
| Each definition names every column of its D1 tables, read with `PRAGMA table_info` on `testD1()`. A new migration column fails until the definition lists it. Only the merchant has no table, and its columns must exist. | `apps/api/test/arch/objects-cover-columns.test.ts` |
| No file under `apps/api/src/mcp/` declares a schema by hand. zod imports, `z.` calls, JSON Schema literals and inline `inputSchema` objects fail. The scan runs before any MCP code exists. | `apps/api/test/arch/mcp-derives-schemas.test.ts` |
| Validation and JSON Schema follow the definition. The preferences object accepts exactly what `parsePreferencePatch` accepts. | `packages/core/src/objects/objects.test.ts` |

`PATCH /api/transactions/:id` already parses through the transaction definition. Web forms and iOS models move over as their screens change. No check covers them yet.

### 2. One write path

Every mutation is a named command. A command is pure over the rows it touches. D1 cannot load the whole ledger per call, so a command lists the rows it reads. `plan(rows, input, now)` returns ops plus a before and after preview. The write module in `apps/api/src/db/write/` loads those rows, runs the plan and applies the ops in one D1 batch through the change log, with actor and batch id. The UI, rules, sync and MCP all call commands.

The interface is `Command` in `packages/core/src/commands/types.ts`. The reference command is `update_transaction`, which recategorizes a transaction and edits its notes, reviewed flag and spending flag. `PATCH /api/transactions/:id` and `setOverride` both run it.

| Check | File |
|---|---|
| INSERT, UPDATE, DELETE or REPLACE SQL outside `apps/api/src/db/write/` and `apps/api/src/db/changes/` fails. Infra tables are exempt by name: Plaid items and locks, webhook dedupe, OAuth tokens, institution logos, prices and sync runs. Burn-down: 8 files, 74 statements. | `apps/api/test/arch/one-write-path.test.ts` |
| A dry run writes nothing, and its preview equals the rows the change log records. An op on a table the change log does not track throws. | `apps/api/src/db/write/run.test.ts` |
| The reference command plans, previews and refuses missing rows. | `packages/core/src/commands/update-transaction.test.ts` |

### 3. Undo is proven

A seeded generator builds synthetic ledgers with accounts, categories, transactions, overrides, tags, a goal, a rule, a stream and an insight. It adds no dependency.

| Check | File |
|---|---|
| Each of the 33 write paths the change log covers runs on 4 seeds, then its undo. Every tracked table must match the start. | `apps/api/test/arch/undo-property.test.ts` |
| 12 seeded runs of 8 random writes, undone newest first, return to the start. | same file |
| 6 seeded agent sessions, each a run of batches by an agent actor, undone together newest first, return to the start. | same file |

A new write path joins the `WRITES` table in that file. Dropping a column from `TRACKED` makes it fail, which was tried.

### 4. One function per figure

Every displayed figure comes from one core function. The headline figures are spent, usual, projected, bills paid, net worth and saved. `headlineFigures` in `packages/core/src/figures/` returns all six.

| Check | File |
|---|---|
| Golden values for the demo month. | `packages/core/src/figures/headline.test.ts` |
| Spending, Wealth and Cash flow show exactly what `headlineFigures` returns for the demo. A screen that computes a figure its own way fails. It caught Saved while this ADR was written. | `apps/web/e2e/headline-figures.e2e.ts` |

This is the cheapest check that fails for real. A scan for imports would pass a screen that imports the function and then adds its own arithmetic. The check reads one month on demo data with Show cents off. It does not cover other periods, other figures, iOS, or duplicate code that happens to agree. Screens still compose some figures in `apps/web/src/lib/` (hero, cash flow, net worth). Moving them onto `headlineFigures` is Web workstream burn-down.

### 5. Money is integer cents behind one formatter

Money is integer cents. Text for money comes from `packages/core/src/money.ts`, through `apps/web/src/lib/format.ts` on the web, which applies Show cents.

| Check | File |
|---|---|
| `Intl.NumberFormat`, `toFixed`, number `toLocaleString`, `toLocaleString` with a currency, and `$` glued to a value fail outside the two formatter files. Burn-down: 2 files, 7 uses. | `apps/api/test/arch/money-format.test.ts` |
| Web files import `formatCents`, `formatDollars`, `formatSigned` and `formatNet` from the web wrapper, so Show cents always applies. Burn-down: 1 file. | same file |

It does not cover Swift, chart axes (`formatAxis`) or percentages.

### 6. Safe agents

- Scopes are checked inside every command on the server. The `/mcp` edge check is a second line.
- Every tool sets the read-only, destructive, idempotent and open-world hints.
- Every write takes an idempotency key. A replay returns the first result. The same key with other input is refused.
- The same holds for a person pressing a button. A long write, such as linking a bank, plans its steps once in D1, then runs them in `waitUntil`. A second press, a timeout or a cut Worker resumes the same steps. The screen reads the stored state, so a reload shows the truth. A refused step rolls the whole session back. `apps/api/src/sources/plaid/link-confirm.test.ts` cuts the run after every commit and checks the final ledger.
- There is no version column on every table. That would need a migration per table, and every sync upsert would bump versions and raise false conflicts. A command may carry the expected before values instead, which its dry-run preview returns. The write batch starts with one guard per expected row. A guard that reads a different value raises an error, so D1 rolls back the whole batch and the tool answers 409 stale. The check is per field, so an agent editing notes never conflicts with a person changing the category.

These checks land with the MCP code. `apps/api/test/arch/agent-safety.test.ts` lists them as todo tests, skipped until the MCP server PR. That PR turns each into a real test, including one read-only refusal per write tool.

### 7. Stable contract

The tool list, order and schemas are snapshotted in the repo. A breaking change fails the snapshot test and needs a contract version bump. This lands with the MCP code, listed in the same todo file.

### Agent undo

Each agent tool call is its own batch, so it can be undone alone. Calls share a session id: the MCP session id, else writes no more than 30 minutes apart. Activity groups a session's calls under one heading with Undo session. Undo session undoes the session's batches newest first. It skips rows edited since and reports them. The property test in point 3 covers a clean session today. The skip and report behaviour lands with the change log PR for agents, with its own test.

### Change log by object

The change log answers "what happened to this object". Migration `0113_change_rows_object.sql` indexes `change_rows (tbl, key_json)`. `objectChanges(entity, id, limit)` returns that object's batches, newest first, with only its rows.

| Check | File |
|---|---|
| History for one transaction lists its batches newest first, and the query plan uses the index. | `apps/api/src/db/changes/history.test.ts` |

## Consequences

- New ledger writes are commands. The burn-down lists only shrink.
- New migration columns need a definition entry first.
- Migration numbers from the MCP plan move up by one, starting at 0114.
- The MCP PRs inherit points 6 and 7 as todo tests to turn real.
