import { type ActionPoint, type RequestPoint, SINGLE_TENANT, toAnalyticsRow } from "@finances/core";
import { expect, it } from "vitest";
import {
  ACTION,
  ACTION_BLOB_NAMES,
  ACTION_DOUBLE_NAMES,
  REQUEST,
  REQUEST_BLOB_NAMES,
  REQUEST_DOUBLE_NAMES,
  TENANT_COLUMN,
} from "./columns.ts";

const request: RequestPoint = {
  kind: "request",
  route: "/api/x",
  method: "GET",
  status: 200,
  wallMs: 11,
  queries: 12,
  dbMs: 13,
  rowsRead: 14,
  rowsWritten: 15,
};
const action: ActionPoint = {
  kind: "action",
  action: "review.next",
  durationMs: 21,
  inputDelayMs: 22,
  processingMs: 23,
  presentationMs: 24,
  requests: 25,
  serverMs: 26,
};

const valueAt = (column: string, row: { blobs: string[]; doubles: number[] }) => {
  const index = Number(column.replace(/\D/g, "")) - 1;
  return column.startsWith("blob") ? row.blobs[index] : row.doubles[index];
};

it("maps request columns to the positions toAnalyticsRow writes", () => {
  const row = toAnalyticsRow(request, SINGLE_TENANT);
  expect(valueAt(REQUEST.route, row)).toBe("/api/x");
  expect(valueAt(REQUEST.status, row)).toBe("200");
  for (const name of REQUEST_DOUBLE_NAMES) expect(valueAt(REQUEST[name], row)).toBe(request[name]);
  expect(REQUEST_BLOB_NAMES).toHaveLength(row.blobs.length);
  expect(REQUEST_DOUBLE_NAMES).toHaveLength(row.doubles.length);
});

it("maps action columns to the positions toAnalyticsRow writes", () => {
  const row = toAnalyticsRow(action, SINGLE_TENANT);
  expect(valueAt(ACTION.action, row)).toBe("review.next");
  for (const name of ACTION_DOUBLE_NAMES) expect(valueAt(ACTION[name], row)).toBe(action[name]);
  expect(ACTION_BLOB_NAMES).toHaveLength(row.blobs.length);
  expect(ACTION_DOUBLE_NAMES).toHaveLength(row.doubles.length);
});

it("indexes by tenant in the first index", () => {
  expect(TENANT_COLUMN).toBe("index1");
  expect(toAnalyticsRow(request, SINGLE_TENANT).indexes[0]).toBe(SINGLE_TENANT);
});
