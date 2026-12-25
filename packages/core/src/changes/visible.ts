import { type ChangeRow, WHOLE_RECORD } from "./types.ts";

const INTERNAL_FIELDS: Partial<Record<ChangeRow["entity"], ReadonlySet<string>>> = {
  transaction: new Set(["transaction_id", "category_override"]),
  account: new Set([
    "external_id",
    "persistent_account_id",
    "balance_missing",
    "bank_last_reported_on",
  ]),
};

export const isTombstoneRow = (r: ChangeRow) =>
  r.entityId.startsWith("removed:") || r.entityId.startsWith("kept:");

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const visibleRows = (rows: readonly ChangeRow[]): ChangeRow[] =>
  rows.filter(
    (r) =>
      !isTombstoneRow(r) &&
      (r.field === WHOLE_RECORD ||
        (!INTERNAL_FIELDS[r.entity]?.has(r.field) && !same(r.before, r.after))),
  );
