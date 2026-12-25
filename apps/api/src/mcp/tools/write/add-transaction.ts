import { type AddTransaction, addTransaction, categorize, type Transaction } from "@finances/core";
import { fail, ok, type ToolContext } from "../../contract.ts";
import { HOUSEHOLD_WIDE, limited } from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { accountsOf, nameTaken, reference, resolveMany, resolveOne } from "./refs.ts";

interface AddArgs {
  account?: string;
  new_account?: string;
  balance_now_cents?: number;
  date?: string;
  amount_cents: number;
  merchant: string;
  category?: string;
  notes?: string;
  tags?: string[];
}

const ruledBy = async (
  ctx: ToolContext,
  row: Transaction,
): Promise<Pick<AddTransaction, "ruled" | "tag_ids">> => {
  const snapshot = await ctx.ledger.snapshot(ctx.today, ctx.today);
  const [after] = categorize({ ...snapshot, transactions: [row] });
  if (!after) return {};
  const { categoryId, merchant, tagIds, countAsSpending } = after;
  return {
    ruled: {
      category_id: categoryId,
      merchant,
      ...(countAsSpending === undefined ? {} : { count_as_spending: countAsSpending }),
    },
    ...(tagIds?.length ? { tag_ids: tagIds } : {}),
  };
};

export const addTransactionTool = commandTool<AddArgs, AddTransaction>({
  name: "add_transaction",
  title: "Add transaction",
  description:
    "Adds a charge (negative) or income (positive) to an account made by hand, never a linked one. Give account, or new_account to create a cash account in the same step, with balance_now_cents: the cash left after this charge, or held now after this income (default 0). date defaults to today. Without category, rules apply.",
  input: {
    account: { kind: "ref", relation: "account", optional: true },
    new_account: { kind: "text", maxLength: 100, optional: true },
    balance_now_cents: { kind: "cents", optional: true },
    date: { kind: "date", optional: true },
    amount_cents: { kind: "cents" },
    merchant: { kind: "text", maxLength: 100 },
    category: { kind: "ref", relation: "category", optional: true },
    notes: { kind: "text", maxLength: 2_000, optional: true },
    tags: { kind: "refs", optional: true },
  },
  command: addTransaction,
  async prepare(args, ctx) {
    if (!args.account === !args.new_account)
      return refuse("invalid_input", "give account or new_account");
    const ref = await reference(ctx);
    let account_id = `hand:${crypto.randomUUID()}`;
    if (args.account) {
      const found = resolveOne(accountsOf(ref), args.account, "account");
      if (!found.ok) return found;
      account_id = found.value;
    } else {
      if (limited(ctx)) return fail(HOUSEHOLD_WIDE);
      const taken = nameTaken(accountsOf(ref), args.new_account, undefined);
      if (taken) return refuse("invalid_input", `An account named ${taken.name} exists`);
    }
    const category = args.category
      ? resolveMany(ref.categories, [args.category], "category")
      : ok([]);
    if (!category.ok) return category;
    const tags = resolveMany(ref.tags ?? [], args.tags ?? [], "tag");
    if (!tags.ok) return tags;
    const id = `hand:${crypto.randomUUID()}`;
    const date = args.date ?? ctx.today;
    const ruled = category.value[0]
      ? {}
      : await ruledBy(ctx, {
          id,
          accountId: account_id,
          date,
          amountCents: args.amount_cents,
          merchant: args.merchant.trim(),
          rawDescription: args.merchant.trim(),
          categoryId: null,
          notes: args.notes ?? "",
          pending: false,
          reviewed: false,
        });
    const tagIds = [...new Set([...tags.value, ...(ruled.tag_ids ?? [])])];
    return ok({
      id,
      account_id,
      date,
      amount_cents: args.amount_cents,
      merchant: args.merchant,
      today: ctx.today,
      ...(category.value[0] ? { category_id: category.value[0] } : {}),
      ...(args.notes ? { notes: args.notes } : {}),
      ...(ruled.ruled ? { ruled: ruled.ruled } : {}),
      ...(tagIds.length ? { tag_ids: tagIds } : {}),
      ...(args.new_account
        ? {
            new_account: {
              name: args.new_account,
              ...(args.balance_now_cents === undefined
                ? {}
                : { balance_now_cents: args.balance_now_cents }),
            },
          }
        : {}),
    });
  },
  summary: (args) =>
    args.new_account ? "Added a transaction and its account" : "Added a transaction",
});
