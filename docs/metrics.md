# Metrics

Performance metrics are operator data. They live in the Analytics Engine dataset `ingot_metrics` and are read only in dashboards: the Cloudflare dashboard, or Grafana over the Analytics Engine SQL API with an operator token. They are never exposed through the MCP server or any route a user can reach. A test in `apps/api/src/mcp/operator-data.test.ts` guards this.

## What is recorded

Each point carries names, route patterns, status codes and numbers only. No amounts, merchants, names, notes, ids or query strings.

The index is an opaque tenant key. Today every point uses one owner tenant. Analytics Engine samples per index, so each tenant keeps its own sample.

The contract is `packages/core/src/telemetry`.

Duration ms runs from the input event to the next paint. It cannot see an action that waits on the server before its visible change. Settled ms runs from the input start until every blocking request attributed to the action has finished, plus the next animation frame. A blocking request is one the screen waits on. Optimistic edits send their write in the background after the snapshot has changed, so those requests count in requests and server ms but not in settled ms. With no blocking request settled ms equals duration ms. Background requests is the count of those writes. Version 1 points have no double7, and the API stores their settled ms as duration ms. Version 2 points have no double8.

| Column | Request point | Action point |
|---|---|---|
| index1 | tenant | tenant |
| blob1 | schema version, `3` | schema version, `3` |
| blob2 | `request` | `action` |
| blob3 | route pattern, such as `GET /api/transactions/:id` | action name, such as `review.confirm` |
| blob4 | method | |
| blob5 | status | |
| blob6 | trace id | |
| double1 | wall ms | duration ms |
| double2 | queries | input delay ms |
| double3 | database ms | processing ms |
| double4 | rows read | presentation ms |
| double5 | rows written | requests |
| double6 | | server ms |
| double7 | | settled ms |
| double8 | | background requests |

## Latency baseline

Measured on main at e98c2ad with synthetic data only. API rows use the budget seed (3,000 transactions, 12 accounts, 40 categories, 30 rules, 24 budget months) through the real app on local SQLite. They have no D1 round trip, so read the query and row counts as the portable numbers. Web rows are medians of 5 runs in demo mode, with 4x CPU throttle from CDP `Emulation.setCPUThrottlingRate`. Timings under about 20 ms are noise.

### Web actions

| Action | Limit ms | Desktop ms | 4x CPU ms |
|---|---|---|---|
| Cold first load, to the main heading | none | 213 | 899 |
| First paint, Review | 300 | 45 | 188 |
| First paint, Spending | 300 | 101 | 488 |
| First paint, Budget | 300 | 51 | 244 |
| First paint, Wealth | 300 | 42 | 172 |
| First paint, Settings | 300 | 18 | 75 |
| First paint, Transactions | 300 | 81 | 366 |
| Open panel (cold) | 100 | 24 (48) | 88 (208) |
| Mark reviewed | 100 | 24 | 112 |
| Recategorize, Transactions | 100 | 28 | 112 |
| Recategorize, Review | 100 | 64 | 248 |
| Review confirm | 100 | 35 | 178 |
| Review exclude | 100 | 31 | 156 |
| Review create rule | 100 | 33 | 196 |
| Search | 100 | 16 | 24 |
| Filter | 200 | 32 | 32 |
| Load older (500 rows) | none | 53 | 222 |
| Palette open | none | 31 | 30 |
| Budget edit | 100 | 32 | 168 |
| Undo (key) | 200 | 56 | 268 |

### API routes

| Route | p50 ms | p95 ms | Queries | Rows read | Bytes |
|---|---|---|---|---|---|
| GET /api/snapshot | 17.8 | 25.9 | 12 | 3,887 | 734,637 |
| GET /api/transactions?limit=100 | 1.8 | 2.2 | 1 | 100 | 21,955 |
| GET /api/transactions?limit=500 | 4.4 | 4.9 | 1 | 500 | 109,640 |
| GET /api/transactions, text search | 1.9 | 2.3 | 1 | 100 | 21,959 |
| GET /api/account-history | 1.4 | 1.6 | 1 | 1,212 | 37,779 |
| GET /api/net-worth | 2.6 | 3.3 | 3 | 2,441 | 14,179 |
| GET /api/changes?limit=50 | 2.5 | 2.9 | 2 | 154 | 27,249 |
| PATCH /api/transactions/:id | 1.1 | 1.5 | 4 | 7 | 217 |
| POST /api/rules/apply | 20.1 | 23.4 | 12 | 4,758 | 24 |
| PUT /api/budget/:month/:categoryId | 0.8 | 1.1 | 7 | 5 | 79 |
| MCP search_transactions | 4.9 | 5.8 | 15 | 1,006 | 21,774 |
| MCP get_net_worth | 5.5 | 8.8 | 16 | 3,334 | 462 |
| MCP get_spending | 3.5 | 5.4 | 13 | 893 | 2,045 |
| MCP get_overview | 3.8 | 4.3 | 16 | 894 | 325 |

### Over their limit at 4x

Spending and Transactions first paint, every Review click action, Review Undo by key, mark reviewed, recategorize in Transactions and the budget edit input. Desktop is under every limit.

## Queries

Slowest actions over the last 7 days:

```sql
SELECT blob3 AS action,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double1, _sample_interval) AS p50_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_ms,
  quantileWeighted(0.95)(double6, _sample_interval) AS p95_server_ms
FROM ingot_metrics
WHERE blob1 = '3' AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY action
ORDER BY p95_ms DESC
LIMIT 25
```

Actions that wait on the network, by settled time over the last 7 days:

```sql
SELECT blob3 AS action,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double7, _sample_interval) AS p50_settled_ms,
  quantileWeighted(0.95)(double7, _sample_interval) AS p95_settled_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_duration_ms
FROM ingot_metrics
WHERE blob1 = '3' AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY action
ORDER BY p95_settled_ms DESC
LIMIT 25
```

A wide gap between settled and duration means the screen changes before the server answers, or waits on it.

Slowest routes over the last 7 days:

```sql
SELECT blob3 AS route,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double1, _sample_interval) AS p50_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_ms,
  SUM(_sample_interval * double4) / SUM(_sample_interval) AS avg_rows_read,
  SUM(_sample_interval * double2) / SUM(_sample_interval) AS avg_queries
FROM ingot_metrics
WHERE blob1 IN ('1', '2', '3') AND blob2 = 'request' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY route
ORDER BY p95_ms DESC
LIMIT 25
```

Add `AND index1 = '<tenant>'` to look at one tenant.

## Speed in the Cloudflare dashboard

No token or Grafana is needed. Every speed metric is a Workers Logs event.

1. Open Workers & Pages, then `finances`, then Observability.
2. Filter `event = action.done`. Set the calculation to p95 of `settledMs` and group by `action`.
3. For routes, filter `event = request.done`, calculation p95 of `wallMs`, group by `route`.
4. For MCP tools, filter `event = mcp.tool`, calculation p95 of `ms`, group by `tool`.

## Reading a single request

Every API response carries a `Server-Timing` header: `db;desc="N queries";dur=<ms>, app;dur=<ms>`. Open the browser's network panel to see it per request. Workers traces show the same request as spans in the Cloudflare dashboard.

## Attribution

An action is named by its `data-action` attribute. A key press has no such attribute on the page body, so the telemetry layer remembers each keydown and resolves it through the element that declares the shortcut in `aria-keyshortcuts`, next to its `data-action`. Disabled elements are skipped.

Events under 16 ms are not reported by the browser, so fast actions record no point. The test in `apps/web/e2e/metrics.e2e.ts` adds a 40 ms listener to each event so attribution is proven for every action.

## Events in Workers Logs

Every event is one object per `console.log`, so Workers Logs indexes each field. The shape is `{event, traceId, sessionId?, ...fields}`. The event names and their fields are the typed schema in `packages/core/src/telemetry/events.ts`. A test rejects any field outside it, so ids, amounts, merchants, notes and emails cannot ride along. Item ids appear only as `itemRef`, an 8 character hash.

The browser sets `x-ingot-trace` (one id per user action) and `x-ingot-session` (one id per tab session). Both are opaque, 8 to 64 characters of `A-Za-z0-9_-`. A missing or malformed trace id is replaced by a generated one. The response echoes `x-ingot-trace`. The trace id is also a span attribute and blob6 of the request point.

| Event | Fields | Logged from |
|---|---|---|
| `request.done` | route, status, wallMs, queries, outcome | the request middleware, and the MCP handler wrapper |
| `plaid.exchange` | outcome (`ok`, `reconnect`), itemRef | the exchange route |
| `link.confirm.step` | step, rows, of | each bank link step. `rows` is the step number, `of` the step count. `finish` is the last step. `rollback` means the ledger refused a step |
| `sync.run` | itemRef, added, removed, outcome | each Plaid item sync. `outcome` is `ok`, `error` or the Plaid item error code |
| `webhook.received` | type (`TRANSACTIONS:SYNC_UPDATES_AVAILABLE`) | the Plaid webhook, after verification |
| `cron.run` | items (jobs run), outcome | the scheduled handler, always, even when a job throws |
| `check.tie_out` | tenant, accountRef, outcome (`ties`, `differs`, `unsettled`, `skipped`, `stale`) | the daily checks, one per checked account. Operator data, never exposed through MCP or a user route |
| `check.duplicates` | tenant, accountRef, sure, likely | the daily checks, one per checked account |
| `alert.raised` | tenant, kind, ref, count | the scheduled handler, once per cause until it clears. Also a `console.error` of `alert:<kind>` |
| `mcp.tool` | tool, ok, ms | each MCP tool call |
| `undo.batch` | kind (`change`, `session`), rows | the undo routes, on success |
| `action.done` | action, durationMs, settledMs, requests, serverMs, backgroundRequests | decoded from `POST /api/metrics`, once per valid action point. Operator data, never exposed through MCP or a user route |
| `client.error` | code, surface, route, action, errorClass?, status? | decoded from `POST /api/metrics`. Carries the body `sessionId` and `traceId` |

`outcome` on `request.done` is `error` for a status of 500 or more, otherwise `ok`. A 4xx is `ok` here, so read `status` for refusals.

`client.error` is also written to Analytics Engine as a `client-error` point: blob3 code, blob4 surface, blob5 route pattern, blob6 action (`none` when no action is active), blob7 error class (empty when absent), blob8 trace id, blob9 session id, double1 status (0 when absent). The browser sends `{kind: "client-error", code, surface, route, action, errorClass?, status?, sessionId?, traceId?}` in the same array as action points. The contract is `packages/core/src/telemetry/client-error.ts`.

- `code` is one of `network`, `timeout`, `aborted`, `http_4xx`, `http_5xx`, `parse`, `render`, `js_error`, `unhandled_rejection`, `access_expired`, `changed_since`, `unknown`, or an 8 character hex hash of the message.
- `surface` is `window`, `boundary`, `fetch`, `alert` or `toast`. `status` (100 to 599) is allowed only on `fetch`.
- `sessionId` and `traceId` ride in the body because `sendBeacon` cannot set headers. When present they replace the request headers on that point's `client.error` event and its row. Request-level events keep the header ids.
- Any other value drops the point.

### Outcomes the platform reports

Every log line is inside an invocation, and Workers Logs stamps the invocation with `$workers.outcome`. The app cannot log after the platform cancels or kills an invocation, so these appear only on the platform's own invocation line, with no `event` field:

| `$workers.outcome` | Meaning |
|---|---|
| `ok` | the handler returned |
| `exception` | the handler threw past the app |
| `exceededCpu` | the invocation hit the CPU limit |
| `exceededMemory` | the invocation hit the memory limit |
| `canceled` | the client went away, or the invocation was cut off. A request that never reaches `request.done` is `canceled` or `exceededCpu` until proven otherwise |

To find requests that died without a `request.done`, list invocations with an outcome other than `ok` and join on `traceId` when the line has one.

## Queries

These are the filters and calculations the Cloudflare observability MCP runs against Workers Logs (`query_worker_observability`, view `events`, with the fields below), and the SQL for Analytics Engine. Field names are the event fields. Replace the time range as needed.

### What errors did users see in the last day

Workers Logs: filter `event = request.done` and `outcome = error`, calculation `count`, group by `route` and `status`, time range 24 hours. Add a second query with `event = client.error`, group by `code`, `surface`, `action`, `route`.

Analytics Engine:

```sql
SELECT blob3 AS route, blob5 AS status, SUM(_sample_interval) AS count
FROM ingot_metrics
WHERE blob2 = 'request' AND intDiv(toUInt32OrZero(blob5), 100) = 5 AND timestamp > NOW() - INTERVAL '1' DAY
GROUP BY route, status
ORDER BY count DESC
```

```sql
SELECT blob3 AS code, blob4 AS surface, blob6 AS action, blob5 AS route, SUM(_sample_interval) AS count
FROM ingot_metrics
WHERE blob2 = 'client-error' AND timestamp > NOW() - INTERVAL '1' DAY
GROUP BY code, surface, action, route
ORDER BY count DESC
```

### What happened in trace X

Workers Logs: filter `traceId = <id>`, view `events`, order by timestamp ascending. The result is every event the user's action caused: `request.done` per request, plus `link.confirm.step`, `sync.run`, `mcp.tool`, `undo.batch` and `client.error`. The same id is a span attribute in Workers traces and blob6 in Analytics Engine:

```sql
SELECT timestamp, blob3 AS route, blob5 AS status, double1 AS wall_ms, double2 AS queries
FROM ingot_metrics
WHERE blob2 = 'request' AND blob6 = '<trace id>'
ORDER BY timestamp
```

### How did the last cron sync go

Workers Logs: filter `event = cron.run`, order by timestamp descending, limit 1. Its `traceId` ties to that run's `sync.run` events: filter `traceId = <that id>`. Each `sync.run` gives `itemRef`, `added`, `removed` and `outcome`. `cron.run` outcome `error` means a job threw, and the invocation's `console.error` line says which.

### Which actions broke the speed limits

Analytics Engine. Limits per action tier are in `packages/core/src/telemetry/tiers.ts`. This lists the slowest actions by settled time, then compare each row with its tier limit:

```sql
SELECT blob3 AS action,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.95)(double7, _sample_interval) AS p95_settled_ms
FROM ingot_metrics
WHERE blob1 = '3' AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '1' DAY
GROUP BY action
ORDER BY p95_settled_ms DESC
```

For the slow requests behind an action, filter `event = request.done` in Workers Logs, calculation `p95` of `wallMs` grouped by `route`.

### Replay session Y

Workers Logs: filter `sessionId = <id>`, order by timestamp ascending. Each line carries `traceId`, so group by it to see one user action at a time. `client.error` lines carry the session id from the beacon body, so browser errors appear in the same replay. `action.done` carries the trace id of the beacon request, not a session id. In Analytics Engine, client errors for a session are `blob2 = 'client-error' AND blob9 = '<id>'`.

### Reconstruct a bank link confirm from its steps

Workers Logs: filter `event = link.confirm.step`, order by timestamp ascending, then group by `traceId`. Each resume of the link is one trace. Steps run `rows` 1 to `of`, ending at `finish`. A trace that ends at `rollback` was refused by the ledger. A trace that stops short with no `rollback` was cut off, and the next trace picks up from the next step. Add the `plaid.exchange` event (the start of the link) and the `request.done` lines of the same traces for status and wall time.

## Checks and alerts

[runbook.md](runbook.md#alerts) says what each alert means and what to do.

Workers Logs: filter `event = alert.raised`, group by `kind`. Filter `event = check.tie_out`, group by `accountRef` and `outcome`. Filter `event = check.duplicates` and `sure > 0` the same way. These lines carry hashed refs. The `check_alerts` table holds the real ids.

The queries below only read. They run against the production database, so each one needs the owner's yes. Run them from `apps/api` with `npx wrangler d1 execute finances --remote --command "<query>"`. Replace `<account id>` with a subject from the first query.

Open alerts:

```sql
SELECT kind, subject, raised_at FROM check_alerts ORDER BY raised_at DESC
```

Bank errors:

```sql
SELECT item_id, institution_name, status, error, last_synced_at, updated_at
FROM plaid_items WHERE error IS NOT NULL
```

Quiet banks:

```sql
SELECT item_id, institution_name, last_synced_at, sync_requested_at, created_at
FROM plaid_items WHERE status = 'live' AND error IS NULL
ORDER BY COALESCE(last_synced_at, created_at)
```

Sync runs:

```sql
SELECT source, started_at, finished_at, ok, error FROM sync_runs ORDER BY id DESC LIMIT 10
```

Balance moves. A day ties when the balance moved as much as posted rows did, or as much as posted and pending rows did together. The check compares days further apart, so one odd day can still tie.

```sql
SELECT date,
  balance_cents - LAG(balance_cents) OVER days AS balance_moved,
  posted_cents - LAG(posted_cents) OVER days AS posted_moved,
  pending_cents - LAG(pending_cents) OVER days AS pending_moved
FROM check_snapshots WHERE account_id = '<account id>'
WINDOW days AS (ORDER BY date)
ORDER BY date DESC LIMIT 14
```

Repeated amounts. This only finds rows on the same day. The check also pairs rows a few days apart, and the Duplicates screen lists those.

```sql
SELECT date, amount_cents, COUNT(*) AS copies
FROM transactions
WHERE account_id = '<account id>' AND date >= date('now', '-30 days')
GROUP BY date, amount_cents HAVING COUNT(*) > 1
ORDER BY date DESC
```

## Known gaps in the observability MCP

- An event without `$workers.outcome` drops the whole response. Every event here is logged inside a request or scheduled invocation, so it always has one.
- Cron invocations cannot be queried through the MCP. The `cron.run` event is logged with its own `traceId`, so a query on `event = cron.run` finds it, but the invocation record itself does not appear. The dashboard is the fallback: Workers, finances, Logs, filtered to the scheduled trigger.
- Analytics Engine data is sampled per index. Counts are `SUM(_sample_interval)`, never `count()`.
- The `cron.run` count in `items` is the number of jobs, not Plaid items. Use `sync.run` for items.
