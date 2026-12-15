import type { IsoDate } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { MAX_SYNC_ROWS } from "../sync/args.ts";
import type { Command, Op } from "./types.ts";

export interface RedateBankRows {
  item_id: string;
  rows: { id: string; date: IsoDate }[];
}

export const redateBankRowsArgs: Args = {
  item_id: { kind: "id" },
  rows: {
    kind: "list",
    of: { kind: "object", fields: { id: { kind: "id" }, date: { kind: "date" } } },
    maxItems: MAX_SYNC_ROWS,
  },
};

export const redateBankRows: Command<RedateBankRows> = {
  name: "redate_bank_rows",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<RedateBankRows>(redateBankRowsArgs, raw),
  reads: ({ rows }) => rows.map(({ id }) => ({ table: "transactions", key: { id } })),
  plan(current, { rows }) {
    const ops = rows.flatMap(({ id, date }, i): Op[] => {
      const found = current[i];
      return found && found.date !== date
        ? [{ kind: "update", table: "transactions", key: { id }, values: { date } }]
        : [];
    });
    return { ok: true, plan: { ops } };
  },
};
