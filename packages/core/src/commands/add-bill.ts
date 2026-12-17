import type { RecurringStream } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, type Op, refused } from "./types.ts";

interface AddBill {
  transaction_id: string;
  stream?: RecurringStream;
}

export const addBillArgs: Args = {
  transaction_id: { kind: "id", description: "The charge whose merchant becomes a bill" },
};

const parsedArgs: Args = { ...addBillArgs, stream: { kind: "any", optional: true } };

export const addBill: Command<AddBill> = {
  name: "add_bill",
  object: "decision",
  destructive: false,
  parse: (raw) => validateArgs<AddBill>(parsedArgs, raw),
  reads: ({ stream }) =>
    stream
      ? [
          { table: "recurring_streams", key: { id: stream.id } },
          { table: "recurring_decisions", key: { stream_key: stream.id } },
        ]
      : [],
  plan([existing], { stream }, now) {
    if (!stream) return refused("invalid_input", "the charge must be an expense with a category");
    const add: Op[] = existing
      ? []
      : [
          {
            kind: "upsert",
            table: "recurring_streams",
            key: { id: stream.id },
            values: {
              source: "detected",
              merchant: stream.merchant,
              cadence: stream.cadence,
              amount_cents: stream.amountCents,
              account_id: stream.accountId,
              category_id: stream.categoryId,
              last_date: stream.lastDate,
              next_date: stream.nextDate,
            },
          },
        ];
    return {
      ok: true,
      plan: {
        ops: [
          ...add,
          {
            kind: "upsert",
            table: "recurring_decisions",
            key: { stream_key: stream.id },
            values: { decision: "confirmed", decided_at: now },
          },
        ],
      },
    };
  },
};
