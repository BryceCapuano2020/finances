import type { ActionName } from "./actions.ts";

export const POINT_VERSION = 1;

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
}

export type MetricPoint = RequestPoint | ActionPoint;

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

export const toAnalyticsRow = (point: MetricPoint): AnalyticsRow =>
  point.kind === "request"
    ? {
        indexes: [`request:${point.route}`],
        blobs: [String(POINT_VERSION), point.kind, point.route, point.method, String(point.status)],
        doubles: [point.wallMs, point.queries, point.dbMs, point.rowsRead, point.rowsWritten],
      }
    : {
        indexes: [`action:${point.action}`],
        blobs: [String(POINT_VERSION), point.kind, point.action],
        doubles: [
          point.durationMs,
          point.inputDelayMs,
          point.processingMs,
          point.presentationMs,
          point.requests,
          point.serverMs,
        ],
      };
