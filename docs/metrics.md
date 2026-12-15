# Metrics

Performance metrics are operator data. They live in the Analytics Engine dataset `ingot_metrics` and are read only in dashboards: the Cloudflare dashboard, or Grafana over the Analytics Engine SQL API with an operator token. They are never exposed through the MCP server or any route a user can reach. A test in `apps/api/src/mcp/operator-data.test.ts` guards this.

## What is recorded

Each point carries names, route patterns, status codes and numbers only. No amounts, merchants, names, notes, ids or query strings.

The index is an opaque tenant key. Today every point uses one owner tenant. Analytics Engine samples per index, so each tenant keeps its own sample.

The contract is `packages/core/src/telemetry`.

| Column | Request point | Action point |
|---|---|---|
| index1 | tenant | tenant |
| blob1 | schema version | schema version |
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

## Queries

Slowest actions over the last 7 days:

```sql
SELECT blob3 AS action,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double1, _sample_interval) AS p50_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_ms,
  quantileWeighted(0.95)(double6, _sample_interval) AS p95_server_ms
FROM ingot_metrics
WHERE blob1 = '1' AND blob2 = 'action' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY action
ORDER BY p95_ms DESC
LIMIT 25
```

Slowest routes over the last 7 days:

```sql
SELECT blob3 AS route,
  SUM(_sample_interval) AS count,
  quantileWeighted(0.5)(double1, _sample_interval) AS p50_ms,
  quantileWeighted(0.95)(double1, _sample_interval) AS p95_ms,
  SUM(_sample_interval * double4) / SUM(_sample_interval) AS avg_rows_read,
  SUM(_sample_interval * double2) / SUM(_sample_interval) AS avg_queries
FROM ingot_metrics
WHERE blob1 = '1' AND blob2 = 'request' AND timestamp > NOW() - INTERVAL '7' DAY
GROUP BY route
ORDER BY p95_ms DESC
LIMIT 25
```

Add `AND index1 = '<tenant>'` to look at one tenant.

## Reading a single request

Every API response carries a `Server-Timing` header: `db;desc="N queries";dur=<ms>, app;dur=<ms>`. Open the browser's network panel to see it per request. Workers traces show the same request as spans in the Cloudflare dashboard.
