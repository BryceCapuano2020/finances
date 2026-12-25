import { tooLarge } from "../money.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { type Command, type Op, refused } from "./types.ts";

export const CORRECTION_CATEGORY = "balance-correction";
export const CORRECTION_NAME = "Balance correction";

export interface CorrectBalance {
  id: string;
  account_id: string;
  difference_cents: number;
  today: string;
}

const fields: Args = {
  id: { kind: "id" },
  account_id: { kind: "id" },
  difference_cents: { kind: "cents" },
  today: { kind: "date" },
};

export const correctBalance: Command<CorrectBalance> = {
  name: "set_balance",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<CorrectBalance>(fields, raw),
  reads: ({ account_id, id }) => [
    { table: "accounts", key: { id: account_id } },
    { table: "transactions", key: { id } },
  ],
  accounts: (_, { account_id }) => [account_id],

  plan([account, taken], { id, account_id, difference_cents, today }, now) {
    if (!account) return refused("not_found", "account not found");
    if (taken) return refused("stale", "that transaction exists");
    if (!account.opened_on || account.closed_on)
      return refused("invalid_input", "only an open account made by hand takes a balance");
    if (tooLarge(difference_cents)) return refused("invalid_input", "that amount is too large");
    if (!difference_cents) return { ok: true, plan: { ops: [] } };
    const row: Op = {
      kind: "upsert",
      table: "transactions",
      key: { id },
      values: {
        account_id,
        date: today,
        amount_cents: difference_cents,
        merchant: CORRECTION_NAME,
        raw_description: CORRECTION_NAME,
        category_id: null,
        notes: "",
        pending: 0,
        reviewed: 1,
      },
    };
    const chosen: Op = {
      kind: "upsert",
      table: "transaction_overrides",
      key: { transaction_id: id },
      values: { category_id: CORRECTION_CATEGORY, category_override: 1, updated_at: now },
    };
    return {
      ok: true,
      plan: { ops: [row, chosen], holds: [{ table: "transactions", key: { id }, values: null }] },
    };
  },
};
