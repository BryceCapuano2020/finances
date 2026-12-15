import type { TenantKey } from "@finances/core";
import { ACTION, METRICS_DATASET, REQUEST, SCHEMA_VERSION, TENANT_COLUMN } from "./columns.ts";

export type PerformanceKind = "actions" | "routes";

const ROW_LIMIT = 25;
const MAX_DAYS = 30;

const quantile = (q: number, column: string) =>
  `quantileWeighted(${q}, ${column}, _sample_interval)`;

const average = (column: string) => `SUM(${column} * _sample_interval) / SUM(_sample_interval)`;

const days = (value: number) => Math.min(MAX_DAYS, Math.max(1, Math.trunc(value) || 1));

const select = (fields: string[], kind: string, tenant: TenantKey, window: number) =>
  [
    `SELECT ${fields.join(", ")}`,
    `FROM ${METRICS_DATASET}`,
    `WHERE ${TENANT_COLUMN} = '${tenant}' AND ${ACTION.version} = '${SCHEMA_VERSION}'`,
    `AND ${ACTION.kind} = '${kind}'`,
    `AND timestamp > NOW() - INTERVAL '${days(window)}' DAY`,
    `GROUP BY name`,
    `ORDER BY p95 DESC`,
    `LIMIT ${ROW_LIMIT}`,
  ].join("\n");

const BUILDERS: Record<PerformanceKind, (tenant: TenantKey, window: number) => string> = {
  actions: (tenant, window) =>
    select(
      [
        `${ACTION.action} AS name`,
        `${quantile(0.5, ACTION.durationMs)} AS p50`,
        `${quantile(0.95, ACTION.durationMs)} AS p95`,
        `SUM(_sample_interval) AS count`,
      ],
      "action",
      tenant,
      window,
    ),
  routes: (tenant, window) =>
    select(
      [
        `${REQUEST.route} AS name`,
        `${quantile(0.5, REQUEST.wallMs)} AS p50`,
        `${quantile(0.95, REQUEST.wallMs)} AS p95`,
        `SUM(_sample_interval) AS count`,
        `${average(REQUEST.rowsRead)} AS avg_rows_read`,
        `${average(REQUEST.queries)} AS avg_queries`,
      ],
      "request",
      tenant,
      window,
    ),
};

export const performanceSql = (kind: PerformanceKind, tenant: TenantKey, window: number) =>
  BUILDERS[kind](tenant, window);
