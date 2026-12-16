import { fieldRows } from "../changes/rows.ts";
import type { ChangeRecord } from "../changes/types.ts";
import type { Cents } from "../domain.ts";
import { type Args, validateArgs } from "../objects/args.ts";
import { adjustOps, adjustSplit } from "../splits/amount-change.ts";
import { MAX_SPLIT_LINES, settleLines } from "../splits/index.ts";
import { type Command, type Op, refused } from "./types.ts";

export interface SplitTransaction {
  id: string;
  account: string;
  amount_cents?: Cents;
  lines?: { category_id: string | null; amount_cents?: Cents }[];
}

export const splitTransactionArgs: Args = {
  id: { kind: "id" },
  account: { kind: "id" },
  amount_cents: { kind: "cents", optional: true },
  lines: {
    kind: "list",
    optional: true,
    maxItems: MAX_SPLIT_LINES,
    of: {
      kind: "object",
      fields: {
        category_id: { kind: "id", nullable: true },
        amount_cents: { kind: "cents", optional: true },
      },
    },
  },
};

const categoriesOf = ({ lines = [] }: SplitTransaction) => [
  ...new Set(lines.flatMap((l) => (l.category_id ? [l.category_id] : []))),
];

const splitOp = (id: string, json: string | null): Op =>
  json === null
    ? { kind: "delete", table: "transaction_splits", key: { transaction_id: id } }
    : {
        kind: "upsert",
        table: "transaction_splits",
        key: { transaction_id: id },
        values: { lines_json: json },
      };

export const splitTransaction: Command<SplitTransaction> = {
  name: "split_transaction",
  object: "transaction",
  destructive: false,
  parse: (raw) => validateArgs<SplitTransaction>(splitTransactionArgs, raw),
  reads: (input) => [
    { table: "transactions", key: { id: input.id } },
    { table: "transaction_splits", key: { transaction_id: input.id } },
    { table: "transaction_overrides", key: { transaction_id: input.id } },
    { table: "accounts", key: { id: input.account } },
    ...categoriesOf(input).map((id) => ({ table: "categories", key: { id } })),
  ],
  accounts: ([row]) => (typeof row?.account_id === "string" ? [row.account_id] : []),

  plan([row, split, override, account, ...categories], input, now) {
    const { id, lines } = input;
    if (!row) return refused("not_found", "transaction not found");
    const missing = categoriesOf(input).filter((_, i) => !categories[i]);
    if (missing.length) return refused("not_found", `categories not found: ${missing.join(", ")}`);
    const oldAmount = Number(row.amount_cents);
    const amount = input.amount_cents ?? oldAmount;
    const ops: Op[] = [];
    const before: ChangeRecord = {};
    const after: ChangeRecord = {};
    if (amount !== oldAmount) {
      if (!account || row.account_id !== input.account)
        return refused("stale", "the row moved to another account");
      if (account.source !== "manual")
        return refused(
          "invalid_input",
          "Bank rows keep the bank's amount. Only manual rows change.",
        );
      ops.push({
        kind: "update",
        table: "transactions",
        key: { id },
        values: { amount_cents: amount },
      });
      before.amount_cents = oldAmount;
      after.amount_cents = amount;
    }
    if (!lines && amount !== oldAmount && split) {
      const adjusted = adjustSplit(split, override ?? null, row, oldAmount, amount, now);
      ops.push(...adjustOps(id, split, adjusted));
      before.lines_json = split.lines_json ?? null;
      after.lines_json = adjusted.split?.lines_json ?? null;
      if (adjusted.override) {
        before.reviewed = override?.reviewed ?? row.reviewed ?? 0;
        after.reviewed = 0;
      }
    }
    if (lines) {
      if (lines.length === 1) return refused("invalid_input", "a split needs at least two lines");
      const settled = settleLines(
        amount,
        lines.map((l) => ({
          categoryId: l.category_id,
          ...(l.amount_cents === undefined ? {} : { amountCents: l.amount_cents }),
        })),
      );
      if (lines.length && !settled.ok)
        return refused(
          "amount_mismatch",
          settled.differenceCents === null
            ? "every line but the last needs an amount"
            : "lines must be nonzero, have the sign of the amount and add up to it",
          { difference_cents: settled.differenceCents },
        );
      const json = lines.length && settled.ok ? JSON.stringify(settled.lines) : null;
      const current = (split?.lines_json as string | undefined) ?? null;
      if (json !== current) {
        ops.push(splitOp(id, json));
        before.lines_json = current;
        after.lines_json = json;
      }
    }
    return { ok: true, plan: { ops, preview: fieldRows("transaction", id, before, after, true) } };
  },
};
