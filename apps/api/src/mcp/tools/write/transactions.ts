import {
  type Args,
  argOf,
  linkTransactions,
  linkTransactionsArgs,
  MAX_ROWS_PER_CALL,
  type TransactionPatch,
  type TransactionsEdit,
  transactionObject,
  updateTransactions,
} from "@finances/core";
import { type Outcome, ok, type ToolContext } from "../../contract.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { accountsOf, type Reference, reference, resolveMany } from "./refs.ts";

interface TransactionsSet {
  category?: string | null;
  notes?: string;
  reviewed?: boolean;
  counts_as_spending?: boolean;
  add_tags?: string[];
  remove_tags?: string[];
}

interface TransactionsQuery {
  text?: string;
  account?: string[];
  category?: string[];
  tag?: string[];
  amount?: { min_cents?: number; max_cents?: number };
  direction?: "in" | "out";
  from?: string;
  to?: string;
  reviewed?: boolean;
}

interface UpdateArgs {
  ids?: string[];
  query?: TransactionsQuery;
  set: TransactionsSet;
}

const props = transactionObject.properties;
const optional = { optional: true } as const;
const refs = (relation: "account" | "category" | "tag") =>
  ({ kind: "refs", relation, optional: true }) as const;

const QUERY = {
  text: { kind: "text", maxLength: 200, optional: true },
  account: refs("account"),
  category: refs("category"),
  tag: refs("tag"),
  amount: {
    kind: "object",
    optional: true,
    fields: {
      min_cents: { kind: "cents", optional: true },
      max_cents: { kind: "cents", optional: true },
    },
  },
  direction: { kind: "enum", values: ["in", "out"], optional: true },
  from: { kind: "date", optional: true },
  to: { kind: "date", optional: true },
  reviewed: { kind: "boolean", optional: true },
} as const satisfies Args;

const UPDATE = {
  ids: { kind: "list", of: { kind: "id" }, optional: true },
  query: { kind: "object", fields: QUERY, optional: true },
  set: {
    kind: "object",
    fields: {
      category: argOf(props.categoryId, optional),
      notes: argOf(props.notes, optional),
      reviewed: argOf(props.reviewed, optional),
      counts_as_spending: argOf(props.countAsSpending, optional),
      add_tags: refs("tag"),
      remove_tags: refs("tag"),
    },
  },
} as const satisfies Args;

const toEdit = (ref: Reference, set: TransactionsSet) => {
  const category =
    typeof set.category === "string"
      ? resolveMany(ref.categories, [set.category], "category")
      : ok([]);
  const add = resolveMany(ref.tags ?? [], set.add_tags ?? [], "tag");
  const remove = resolveMany(ref.tags ?? [], set.remove_tags ?? [], "tag");
  if (!category.ok) return category;
  if (!add.ok) return add;
  if (!remove.ok) return remove;
  const patch: TransactionPatch = Object.fromEntries(
    Object.entries({
      categoryId: set.category === null ? null : category.value[0],
      notes: set.notes,
      reviewed: set.reviewed,
      countAsSpending: set.counts_as_spending,
    }).filter(([, v]) => v !== undefined),
  );
  return ok({
    set: patch,
    ...(set.add_tags ? { addTags: add.value } : {}),
    ...(set.remove_tags ? { removeTags: remove.value } : {}),
  });
};

const matching = async (
  ctx: ToolContext,
  ref: Reference,
  q: TransactionsQuery,
): Promise<Outcome<string[]>> => {
  const accounts = resolveMany(accountsOf(ref), q.account ?? [], "account");
  const categories = resolveMany(ref.categories, q.category ?? [], "category");
  const tags = resolveMany(ref.tags ?? [], q.tag ?? [], "tag");
  if (!accounts.ok) return accounts;
  if (!categories.ok) return categories;
  if (!tags.ok) return tags;
  const accountIds = accounts.value.filter((id) => ctx.allows(id));
  if (accounts.value.length && !accountIds.length) return ok([]);
  const found = await ctx.ledger.transactions({
    limit: MAX_ROWS_PER_CALL + 1,
    ...(q.text ? { text: q.text } : {}),
    ...(accountIds.length ? { accountIds } : {}),
    ...(categories.value.length ? { categoryIds: categories.value } : {}),
    ...(tags.value.length ? { tagIds: tags.value } : {}),
    ...(q.amount?.min_cents === undefined ? {} : { minCents: q.amount.min_cents }),
    ...(q.amount?.max_cents === undefined ? {} : { maxCents: q.amount.max_cents }),
    ...(q.direction ? { direction: q.direction } : {}),
    ...(q.from ? { from: q.from } : {}),
    ...(q.to ? { to: q.to } : {}),
    ...(q.reviewed === undefined ? {} : { reviewed: q.reviewed }),
  });
  return ok(found.map((t) => t.id));
};

export const updateTransactionsTool = commandTool<UpdateArgs, TransactionsEdit>({
  name: "update_transactions",
  title: "Update transactions",
  description:
    "Sets the category, notes, tags, reviewed flag or spending flag on up to 500 transactions, chosen by ids or a query.",
  input: UPDATE,
  command: updateTransactions,
  async prepare(args, ctx) {
    if (!args.ids === !args.query) return refuse("invalid_input", "Give ids or query, not both");
    const ref = await reference(ctx);
    const edit = toEdit(ref, args.set);
    if (!edit.ok) return edit;
    const ids = args.ids ? ok(args.ids) : await matching(ctx, ref, args.query ?? {});
    if (!ids.ok) return ids;
    if (ids.value.length > MAX_ROWS_PER_CALL)
      return refuse("too_many_rows", `More than ${MAX_ROWS_PER_CALL} transactions in one call`, {
        details: { limit: MAX_ROWS_PER_CALL },
      });
    if (!ids.value.length) return refuse("not_found", "No transactions match");
    return ok({ ids: ids.value, ...edit.value });
  },
  summary: (_, rows) => `Changed ${counted(rows, "transaction")}`,
});

interface LinkArgs {
  kind: "payback" | "transfer";
  action: "link" | "unlink";
}

export const linkTransactionsTool = commandTool<LinkArgs, LinkArgs>({
  name: "link_transactions",
  title: "Link transactions",
  description: "Links or unlinks a payback to its charge, or the two sides of a transfer.",
  input: linkTransactionsArgs,
  command: linkTransactions,
  prepare: async (args) => ok(args),
  summary: ({ kind, action }) => `${action === "link" ? "Linked" : "Unlinked"} a ${kind}`,
});
