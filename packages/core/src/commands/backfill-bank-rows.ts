import type { ChangeRecord } from "../changes/types.ts";
import type { IsoDate } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { detailFields, MAX_SYNC_ROWS } from "../sync/args.ts";
import { DETAIL_FIELDS, detailValues } from "../sync/fields.ts";
import type { BankDetails } from "../sync/types.ts";
import type { Command, Op } from "./types.ts";

export interface BackfillBankRows {
  item_id: string;
  rows: ({ id: string; date: IsoDate } & Partial<BankDetails>)[];
}

export const backfillBankRowsArgs: Args = {
  item_id: { kind: "id" },
  rows: {
    kind: "list",
    of: {
      kind: "object",
      fields: { id: { kind: "id" }, date: { kind: "date" }, ...detailFields },
    },
    maxItems: MAX_SYNC_ROWS,
  },
};

export const backfillBankRows: Command<BackfillBankRows> = {
  name: "backfill_bank_rows",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<BackfillBankRows>(backfillBankRowsArgs, raw),
  reads: ({ rows }) => rows.map(({ id }) => ({ table: "transactions", key: { id } })),
  plan(current, { rows }) {
    const ops = rows.flatMap((row, i): Op[] => {
      const found = current[i];
      if (!found) return [];
      const values: ChangeRecord = { date: row.date, ...detailValues(row) };
      const differs = ["date", ...DETAIL_FIELDS].some((f) => (found[f] ?? null) !== values[f]);
      return differs
        ? [{ kind: "update", table: "transactions", key: { id: row.id }, values }]
        : [];
    });
    return { ok: true, plan: { ops } };
  },
};
