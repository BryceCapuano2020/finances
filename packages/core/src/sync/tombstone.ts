import type { ChangeRecord } from "../changes/types.ts";
import type { Op, RowRef } from "../commands/types.ts";
import { BANK_ID_PREFIX, TOMBSTONES_TABLE } from "./types.ts";

export const isBankId = (id: string) => id.startsWith(BANK_ID_PREFIX);

export const tombstoneReads = (ids: string[]): RowRef[] =>
  ids.map((id) => ({ table: TOMBSTONES_TABLE, key: { transaction_id: id } }));

export const tombstoned = (rows: (ChangeRecord | null)[], ids: string[]) =>
  new Set(ids.filter((_, i) => rows[i]));

const tombstone = (id: string, accountId: string): Op => ({
  kind: "upsert",
  table: TOMBSTONES_TABLE,
  key: { transaction_id: id },
  values: { account_id: accountId },
});

/** Keeps what a person removed, so a statement import can tell its line has been here. */
export const removedByHand = (row: ChangeRecord): Op => ({
  kind: "upsert",
  table: TOMBSTONES_TABLE,
  key: { transaction_id: String(row.id) },
  values: {
    account_id: String(row.account_id),
    date: String(row.date),
    amount_cents: Number(row.amount_cents),
    description: String(row.raw_description ?? ""),
  },
});

export const writeTombstone = (id: string, accountId: string): Op[] =>
  isBankId(id) ? [tombstone(id, accountId)] : [];

export const clearTombstone = (id: string): Op => ({
  kind: "delete",
  table: TOMBSTONES_TABLE,
  key: { transaction_id: id },
});
