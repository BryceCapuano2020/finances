import type { RecurringStream } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { isInferred } from "../recurring/bill-marks.ts";
import { type Command, type Op, refused } from "./types.ts";

interface SetBill {
  transaction_id?: string;
  bill_id?: string;
  is_bill: boolean;
  streams?: RecurringStream[];
}

export const setBillArgs: Args = {
  transaction_id: {
    kind: "id",
    optional: true,
    description: "A charge whose merchant becomes a bill, or stops being one",
  },
  bill_id: {
    kind: "id",
    optional: true,
    description: "A bill from get_plan (category id) or get_recurring (stream_key)",
  },
  is_bill: { kind: "boolean" },
};

const parsedArgs: Args = { ...setBillArgs, streams: { kind: "any", optional: true } };

const streamRow = (s: RecurringStream): Op => ({
  kind: "upsert",
  table: "recurring_streams",
  key: { id: s.id },
  values: {
    source: isInferred(s) ? "inferred" : "detected",
    merchant: s.merchant,
    cadence: s.cadence,
    amount_cents: s.amountCents,
    account_id: s.accountId,
    category_id: s.categoryId,
    last_date: s.lastDate,
    next_date: s.nextDate,
  },
});

export const setBill: Command<SetBill> = {
  name: "set_bill",
  object: "decision",
  destructive: false,
  parse: (raw) => validateArgs<SetBill>(parsedArgs, raw),
  reads: ({ streams = [] }) =>
    streams.flatMap((s) => [
      { table: "recurring_streams", key: { id: s.id } },
      { table: "recurring_decisions", key: { stream_key: s.id } },
    ]),
  plan(rows, { is_bill, streams = [] }, now) {
    if (streams.length === 0) return refused("not_found", "no bill or recurring charge found");
    const ops = streams.flatMap((s, i): Op[] => {
      const [row, decided] = [rows[i * 2], rows[i * 2 + 1]];
      if (is_bill && isInferred(s))
        return [
          ...(row
            ? [{ kind: "delete" as const, table: "recurring_streams", key: { id: s.id } }]
            : []),
          ...(decided
            ? [{ kind: "delete" as const, table: "recurring_decisions", key: { stream_key: s.id } }]
            : []),
        ];
      return [
        ...(row ? [] : [streamRow(s)]),
        {
          kind: "upsert",
          table: "recurring_decisions",
          key: { stream_key: s.id },
          values: { decision: is_bill ? "confirmed" : "rejected", decided_at: now },
        },
      ];
    });
    return { ok: true, plan: { ops } };
  },
};
