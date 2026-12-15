export const METRICS_DATASET = "finances_metrics";
export const SCHEMA_VERSION = "1";
export const TENANT_COLUMN = "index1";

const columns = <const N extends readonly string[]>(prefix: "blob" | "double", names: N) =>
  Object.fromEntries(names.map((name, i) => [name, `${prefix}${i + 1}`])) as Record<
    N[number],
    string
  >;

export const REQUEST_BLOB_NAMES = ["version", "kind", "route", "method", "status"] as const;
export const REQUEST_DOUBLE_NAMES = [
  "wallMs",
  "queries",
  "dbMs",
  "rowsRead",
  "rowsWritten",
] as const;
export const ACTION_BLOB_NAMES = ["version", "kind", "action"] as const;
export const ACTION_DOUBLE_NAMES = [
  "durationMs",
  "inputDelayMs",
  "processingMs",
  "presentationMs",
  "requests",
  "serverMs",
] as const;

export const REQUEST = {
  ...columns("blob", REQUEST_BLOB_NAMES),
  ...columns("double", REQUEST_DOUBLE_NAMES),
};
export const ACTION = {
  ...columns("blob", ACTION_BLOB_NAMES),
  ...columns("double", ACTION_DOUBLE_NAMES),
};
