import { FIRST_HAND_DAY } from "../accounts/hand.ts";
import { NEW_HAND_ACCOUNTS, type NewHandAccount } from "../accounts/hand-entry.ts";
import { tooLarge } from "../money.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { createAccount } from "./create-account.ts";
import { type Command, type Op, refused } from "./types.ts";
import { MAX_MERCHANT } from "./update-transaction.ts";

export interface AddTransaction {
  id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  category_id?: string;
  notes?: string;
  tag_ids?: string[];
  ruled?: { category_id: string | null; merchant: string; count_as_spending?: boolean };
  new_account?: { name: string; balance_now_cents?: number; type?: NewHandAccount };
  today: string;
}

const ruled: Args = {
  category_id: { kind: "id", nullable: true },
  merchant: { kind: "text", maxLength: MAX_MERCHANT },
  count_as_spending: { kind: "boolean", optional: true },
};

const newAccount: Args = {
  name: { kind: "text", maxLength: MAX_MERCHANT },
  balance_now_cents: { kind: "cents", optional: true },
  type: { kind: "enum", values: [...NEW_HAND_ACCOUNTS], optional: true },
};

const fields: Args = {
  id: { kind: "id" },
  account_id: { kind: "id" },
  date: { kind: "date" },
  amount_cents: { kind: "cents" },
  merchant: { kind: "text", maxLength: MAX_MERCHANT },
  category_id: { kind: "id", optional: true },
  notes: { kind: "text", maxLength: 2_000, optional: true },
  tag_ids: { kind: "refs", optional: true },
  ruled: { kind: "object", fields: ruled, optional: true },
  new_account: { kind: "object", fields: newAccount, optional: true },
  today: { kind: "date" },
};

export const addTransaction: Command<AddTransaction> = {
  name: "add_transaction",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<AddTransaction>(fields, raw),
  reads: ({ account_id, id, category_id }) => [
    { table: "accounts", key: { id: account_id } },
    { table: "transactions", key: { id } },
    ...(category_id ? [{ table: "categories", key: { id: category_id } }] : []),
  ],
  accounts: (_, { account_id }) => [account_id],

  plan([account, taken, category], input, now) {
    const { id, account_id, date, amount_cents, category_id, new_account, today } = input;
    const merchant = input.merchant.trim();
    if (taken) return refused("invalid_input", "that transaction exists");
    if (!merchant) return refused("invalid_input", "merchant is required");
    if (!amount_cents) return refused("invalid_input", "amount cannot be zero");
    if ([amount_cents, new_account?.balance_now_cents ?? 0].some(tooLarge))
      return refused("invalid_input", "that amount is too large");
    if (date < FIRST_HAND_DAY) return refused("invalid_input", "date cannot be before 2000");
    if (date > today) return refused("invalid_input", "date cannot be after today");
    if (category_id && !category) return refused("not_found", "category not found");
    const made =
      new_account &&
      createAccount.plan(
        [account ?? null],
        {
          id: account_id,
          name: new_account.name,
          type: new_account.type ?? "cash",
          balance_cents: (new_account.balance_now_cents ?? 0) - amount_cents,
          today,
        },
        now,
      );
    if (made && !made.ok) return made;
    if (!made && !account) return refused("not_found", "account not found");
    if (!made && (!account?.opened_on || account.closed_on))
      return refused("invalid_input", "add only to an open account made by hand");
    const ops: Op[] = made ? [...made.plan.ops] : [];
    ops.push({
      kind: "upsert",
      table: "transactions",
      key: { id },
      values: {
        account_id,
        date,
        amount_cents,
        merchant: input.ruled?.merchant ?? merchant,
        raw_description: merchant,
        category_id: input.ruled?.category_id ?? null,
        notes: input.notes ?? "",
        pending: 0,
        reviewed: category_id ? 1 : 0,
      },
    });
    const counted = input.ruled?.count_as_spending;
    if (category_id || counted !== undefined)
      ops.push({
        kind: "upsert",
        table: "transaction_overrides",
        key: { transaction_id: id },
        values: {
          category_id: category_id ?? null,
          category_override: category_id ? 1 : 0,
          count_as_spending: counted === undefined ? null : Number(counted),
          updated_at: now,
        },
      });
    if (input.tag_ids?.length)
      ops.push({
        kind: "upsert",
        table: "transaction_tags",
        key: { transaction_id: id },
        values: { tag_ids: [...input.tag_ids].sort() },
      });
    return {
      ok: true,
      plan: { ops, holds: [{ table: "transactions", key: { id }, values: null }] },
    };
  },
};
