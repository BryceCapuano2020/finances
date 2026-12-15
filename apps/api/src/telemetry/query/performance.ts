import { SINGLE_TENANT, type TenantKey } from "@finances/core";
import type { Env } from "../../env.ts";
import { type AnalyticsCredentials, analyticsSql, type FetchPort, type SqlRow } from "./client.ts";
import { type PerformanceKind, performanceSql } from "./sql.ts";

interface PerformanceRow {
  name: string;
  count: number;
  p50_ms: number;
  p95_ms: number;
  avg_rows_read?: number;
  avg_queries?: number;
}

type PerformanceReport =
  | { status: "ok"; rows: PerformanceRow[] }
  | { status: "unavailable"; message: string };

export type PerformanceSource = (kind: PerformanceKind, days: number) => Promise<PerformanceReport>;

type MetricsEnv = Pick<Env, "CF_ACCOUNT_ID" | "CF_ANALYTICS_TOKEN">;

export const analyticsCredentials = (env: MetricsEnv): AnalyticsCredentials | null => {
  const { CF_ACCOUNT_ID: accountId, CF_ANALYTICS_TOKEN: token } = env;
  return accountId && token ? { accountId, token } : null;
};

const round = (value: unknown) => Math.round(Number(value) * 10) / 10;

const toRow = (row: SqlRow, kind: PerformanceKind): PerformanceRow => ({
  name: String(row.name),
  count: Math.round(Number(row.count)),
  p50_ms: round(row.p50),
  p95_ms: round(row.p95),
  ...(kind === "routes" && {
    avg_rows_read: round(row.avg_rows_read),
    avg_queries: round(row.avg_queries),
  }),
});

export const performanceSource =
  (
    credentials: AnalyticsCredentials,
    tenant: TenantKey,
    fetchPort: FetchPort = (input, init) => fetch(input, init),
  ): PerformanceSource =>
  async (kind, days) => {
    const result = await analyticsSql(credentials, performanceSql(kind, tenant, days), fetchPort);
    return result.ok
      ? { status: "ok", rows: result.rows.map((row) => toRow(row, kind)) }
      : { status: "unavailable", message: result.message };
  };

export const performanceSourceFor = (
  env: MetricsEnv,
  tenant: TenantKey = SINGLE_TENANT,
): PerformanceSource | undefined => {
  const credentials = analyticsCredentials(env);
  return credentials ? performanceSource(credentials, tenant) : undefined;
};
