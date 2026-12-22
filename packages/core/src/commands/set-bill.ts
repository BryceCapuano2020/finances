import { type Args, validateArgs } from "../objects/args.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { scheduleRecord } from "./schedule-row.ts";
import { type Command, type Op, refused } from "./types.ts";

interface SetBill {
  transaction_id?: string;
  bill_id?: string;
  is_bill: boolean;
  entries?: ScheduleEntry[];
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

const parsedArgs: Args = { ...setBillArgs, entries: { kind: "any", optional: true } };

const ref = (id: string) => ({ table: "schedule_entries", key: { id } });

export const setBill: Command<SetBill> = {
  name: "set_bill",
  object: "decision",
  destructive: false,
  parse: (raw) => validateArgs<SetBill>(parsedArgs, raw),
  reads: ({ entries = [] }) => entries.map((e) => ref(e.id)),
  accounts: (rows, { entries = [] }) => [
    ...new Set(
      [...rows.map((r) => r?.account_id), ...entries.map((e) => e.accountId)].filter(
        (id): id is string => typeof id === "string",
      ),
    ),
  ],
  plan(_, { entries = [] }, now) {
    if (entries.length === 0) return refused("not_found", "no bill or recurring charge found");
    const ops = entries.map((entry): Op => {
      const { id, ...values } = scheduleRecord(entry, now);
      return { kind: "upsert", ...ref(id as string), values };
    });
    return { ok: true, plan: { ops } };
  },
};
