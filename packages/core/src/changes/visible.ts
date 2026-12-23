import { type ChangeRow, WHOLE_RECORD } from "./types.ts";

const INTERNAL_TRANSACTION_FIELDS = new Set(["transaction_id", "category_override"]);

export const isTombstoneRow = (r: ChangeRow) =>
  r.entityId.startsWith("removed:") || r.entityId.startsWith("kept:");

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export const visibleRows = (rows: readonly ChangeRow[]): ChangeRow[] =>
  rows.filter(
    (r) =>
      !isTombstoneRow(r) &&
      (r.field === WHOLE_RECORD ||
        (!(r.entity === "transaction" && INTERNAL_TRANSACTION_FIELDS.has(r.field)) &&
          !same(r.before, r.after))),
  );
