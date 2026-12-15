import type { ActionName } from "./actions.ts";
import type { ClientErrorPoint } from "./client-error.ts";

export const POINT_VERSION = 3;

export interface DbCost {
  queries: number;
  dbMs: number;
  rowsRead: number;
  rowsWritten: number;
}

export interface RequestPoint extends DbCost {
  kind: "request";
  route: string;
  method: string;
  status: number;
  wallMs: number;
  traceId?: string;
}

export interface ActionPoint {
  kind: "action";
  action: ActionName;
  durationMs: number;
  inputDelayMs: number;
  processingMs: number;
  presentationMs: number;
  requests: number;
  serverMs: number;
  settledMs: number;
  backgroundRequests?: number;
  sessionId?: string;
  traceId?: string;
}

export type MetricPoint = RequestPoint | ActionPoint | ClientErrorPoint;

declare const tenantBrand: unique symbol;

export type TenantKey = string & { readonly [tenantBrand]: true };

export const SINGLE_TENANT = "owner" as TenantKey;

export const asTenantKey = (opaque: string): TenantKey => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(opaque)) throw new Error("Tenant key must be an opaque token");
  return opaque as TenantKey;
};

export interface AnalyticsRow {
  indexes: [string];
  blobs: string[];
  doubles: number[];
}

export const emptyDbCost = (): DbCost => ({ queries: 0, dbMs: 0, rowsRead: 0, rowsWritten: 0 });

export const addDbCost = (total: DbCost, add: DbCost): DbCost => ({
  queries: total.queries + add.queries,
  dbMs: total.dbMs + add.dbMs,
  rowsRead: total.rowsRead + add.rowsRead,
  rowsWritten: total.rowsWritten + add.rowsWritten,
});

export const toAnalyticsRow = (point: MetricPoint, tenant: TenantKey): AnalyticsRow =>
  point.kind === "client-error"
    ? {
        indexes: [tenant],
        blobs: [
          String(POINT_VERSION),
          point.kind,
          point.code,
          point.surface,
          point.route,
          point.action,
          point.errorClass ?? "",
          point.traceId ?? "",
          point.sessionId ?? "",
        ],
        doubles: [point.status ?? 0],
      }
    : point.kind === "request"
      ? {
          indexes: [tenant],
          blobs: [
            String(POINT_VERSION),
            point.kind,
            point.route,
            point.method,
            String(point.status),
            ...(point.traceId ? [point.traceId] : []),
          ],
          doubles: [point.wallMs, point.queries, point.dbMs, point.rowsRead, point.rowsWritten],
        }
      : {
          indexes: [tenant],
          blobs: [String(POINT_VERSION), point.kind, point.action],
          doubles: [
            point.durationMs,
            point.inputDelayMs,
            point.processingMs,
            point.presentationMs,
            point.requests,
            point.serverMs,
            point.settledMs,
            point.backgroundRequests ?? 0,
          ],
        };
