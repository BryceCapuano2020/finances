# Metrics

Performance metrics are operator data. They live in the Analytics Engine dataset `ingot_metrics` and are read only in dashboards: the Cloudflare dashboard, or Grafana over the Analytics Engine SQL API with an operator token. They are never exposed through the MCP server or any route a user can reach. A test in `apps/api/src/mcp/operator-data.test.ts` guards this.

## What is recorded

Each point carries names, route patterns, status codes and numbers only. No amounts, merchants, names, notes, ids or query strings.

The index is an opaque tenant key. Today every point uses one owner tenant. Analytics Engine samples per index, so each tenant keeps its own sample.

The contract is `packages/core/src/telemetry`.

Duration ms runs from the input event to the next paint. It cannot see an action that waits on the server before its visible change. Settled ms runs from the input start until every request attributed to the action has finished, plus the next animation frame. With no request it equals duration ms. Version 1 points have no double7, and the API stores their settled ms as duration ms.

| Column | Request point | Action point |
|---|---|---|
| index1 | tenant | tenant |
| blob1 | schema version, `2` | schema version, `2` |
| blob2 | `request` | `action` |
| blob3 | route pattern, such as `GET /api/transactions/:id` | action name, such as `review.confirm` |
| blob4 | method | |
| blob5 | status | |
| double1 | wall ms | duration ms |
| double2 | queries | input delay ms |
| double3 | database ms | processing ms |
| double4 | rows read | presentation ms |
| double5 | rows written | requests |
| double6 | | server ms |
| double7 | | settled ms |

## Queries

Slowest actions over the last 7 days:

```sql
SELECT blob3 AS action,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double1, _sample_interval) AS p50_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_ms,
  quantileWeighted(0.95)(double6, _sample_interval) AS p95_server_ms
FROM ingot_metrics
WHERE blob1 IN ('1', '2') AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '7' DAY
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
WHERE blob1 = '2' AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '7' DAY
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
WHERE blob1 IN ('1', '2') AND blob2 = 'request' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY route
ORDER BY p95_ms DESC
LIMIT 25
```

Add `AND index1 = '<tenant>'` to look at one tenant.

## Reading a single request

Every API response carries a `Server-Timing` header: `db;desc="N queries";dur=<ms>, app;dur=<ms>`. Open the browser's network panel to see it per request. Workers traces show the same request as spans in the Cloudflare dashboard.

## Attribution

An action is named by its `data-action` attribute. A key press has no such attribute on the page body, so the telemetry layer remembers each keydown and resolves it through the element that declares the shortcut in `aria-keyshortcuts`, next to its `data-action`. Disabled elements are skipped.

Events under 16 ms are not reported by the browser, so fast actions record no point. The test in `apps/web/e2e/metrics.e2e.ts` adds a 40 ms listener to each event so attribution is proven for every action.
