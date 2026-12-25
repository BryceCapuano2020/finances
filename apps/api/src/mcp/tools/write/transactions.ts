import {
  type Args,
  argOf,
  type CategoryKind,
  deleteTransactions,
  inReviewQueue,
  linkTransactions,
  linkTransactionsArgs,
  MAX_MERCHANT,
  MAX_ROWS_PER_CALL,
  MAX_SPLIT_LINES,
  type RowEdit,
  type SplitTransaction,
  splitTransaction,
  type TransactionPatch,
  type TransactionsDeletion,
  type TransactionsEdit,
  transactionObject,
  updateTransactions,
} from "@finances/core";
import { skippedNote, skipSplitCategories } from "../../../db/split-category-skip.ts";
import { withMergedAccounts } from "../../../merged-accounts.ts";
import { fail, type Outcome, ok, type ToolContext } from "../../contract.ts";
import { TIED_OUTSIDE, tiedOutside } from "../../limited.ts";
import { commandTool, refuse } from "../../plan/command-tool.ts";
import { counted } from "../../rows.ts";
import { ofOneMerchant, onScreen, snapshotFor } from "../read/listed.ts";
import { accountNames } from "../read/load.ts";
import { searched } from "../read/searched.ts";
import { accountsOf, type Reference, reference, resolveMany } from "./refs.ts";
import { editEffect, linkEffect } from "./spent-effect.ts";

interface TransactionsSet {
  account?: string;
  category?: string | null;
  notes?: string;
  reviewed?: boolean;
  counts_as_spending?: boolean;
  merchant?: string;
  date?: string;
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
  merchant?: string;
  unmatched?: boolean;
  include_closed?: boolean;
  include_bank_text?: boolean;
}

interface UpdateArgs {
  ids?: string[];
  query?: TransactionsQuery;
  set?: TransactionsSet;
  updates?: { id: string; set: TransactionsSet }[];
  clear_counts_as_spending?: boolean;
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
  merchant: { kind: "text", maxLength: 200, optional: true },
  unmatched: { kind: "boolean", optional: true },
  include_closed: { kind: "boolean", optional: true },
  include_bank_text: {
    kind: "boolean",
    optional: true,
    description: "Also take rows that text finds only in the bank's description",
  },
} as const satisfies Args;

interface Matches {
  ids: string[];
  left: number;
}

const BANK_TEXT_NOTE =
  "Unlike search_transactions, query.text skips rows found only in the bank's description unless query.include_bank_text is true.";

const leftNote = (left: number) =>
  `${counted(left, "transaction")} found only in the bank's text left alone. Set query.include_bank_text to include ${left === 1 ? "it" : "them"}`;

const SET = {
  kind: "object",
  fields: {
    category: argOf(props.categoryId, optional),
    notes: argOf(props.notes, optional),
    reviewed: argOf(props.reviewed, optional),
    counts_as_spending: argOf(props.countAsSpending, optional),
    merchant: { kind: "text", maxLength: MAX_MERCHANT, optional: true },
    date: argOf(props.date, optional),
    add_tags: refs("tag"),
    remove_tags: refs("tag"),
    account: { kind: "ref", relation: "account", optional: true },
  },
} as const satisfies Args["x"];

const SELECT = {
  ids: { kind: "list", of: { kind: "id" }, optional: true },
  query: { kind: "object", fields: QUERY, optional: true },
} as const satisfies Args;

const UPDATE = {
  ...SELECT,
  set: { ...SET, optional: true },
  updates: {
    kind: "list",
    of: { kind: "object", fields: { id: { kind: "id" }, set: SET } },
    maxItems: MAX_ROWS_PER_CALL,
    optional: true,
  },
  clear_counts_as_spending: {
    kind: "boolean",
    optional: true,
    description: "Spending flag back to undecided. Use with ids or query",
  },
} as const satisfies Args;

const EVERY_ROW = 1_000_000;

const toEdit = (ref: Reference, set: TransactionsSet): Outcome<Omit<RowEdit, "id">> => {
  const category =
    typeof set.category === "string"
      ? resolveMany(ref.categories, [set.category], "category")
      : ok([]);
  const add = resolveMany(ref.tags ?? [], set.add_tags ?? [], "tag");
  const remove = resolveMany(ref.tags ?? [], set.remove_tags ?? [], "tag");
  const account = set.account
    ? resolveMany(accountsOf(ref), [set.account], "account")
    : ok([] as string[]);
  if (!category.ok) return category;
  if (!add.ok) return add;
  if (!remove.ok) return remove;
  if (!account.ok) return account;
  const patch: TransactionPatch = Object.fromEntries(
    Object.entries({
      categoryId: set.category === null ? null : category.value[0],
      notes: set.notes,
      reviewed: set.reviewed,
      countAsSpending: set.counts_as_spending,
      merchant: set.merchant,
      date: set.date,
    }).filter(([, v]) => v !== undefined),
  );
  return ok({
    set: patch,
    ...(set.add_tags ? { addTags: add.value } : {}),
    ...(set.remove_tags ? { removeTags: remove.value } : {}),
    ...(account.value[0] ? { account: account.value[0] } : {}),
  });
};

const matching = async (
  ctx: ToolContext,
  ref: Reference,
  q: TransactionsQuery,
): Promise<Outcome<Matches>> => {
  const accounts = resolveMany(accountNames(ref.accounts), q.account ?? [], "account");
  const categories = resolveMany(ref.categories, q.category ?? [], "category");
  const tags = resolveMany(ref.tags ?? [], q.tag ?? [], "tag");
  if (!accounts.ok) return accounts;
  if (!categories.ok) return categories;
  if (!tags.ok) return tags;
  const accountIds = withMergedAccounts(ref.accounts, accounts.value).filter((id) =>
    ctx.allows(id),
  );
  if (accounts.value.length && !accountIds.length) return ok({ ids: [], left: 0 });
  if (q.text && !q.text.trim()) return ok({ ids: [], left: 0 });
  const query = {
    limit: EVERY_ROW,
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
    ...(q.include_closed === false ? { openOnly: true } : {}),
    ...(q.unmatched === undefined ? {} : { unmatched: q.unmatched }),
  };
  const found = await searched(ctx, query);
  const queued = q.reviewed === false ? found.filter(inReviewQueue) : found;
  const onList = onScreen(await snapshotFor(ctx, queued), queued, q.direction);
  const listed = q.merchant ? ofOneMerchant(onList, q.merchant) : onList;
  const ids = listed.map((t) => t.id);
  if (!q.text || q.include_bank_text) return ok({ ids, left: 0 });
  const named = new Set((await searched(ctx, query, false)).map((t) => t.id));
  const kept = ids.filter((id) => named.has(id));
  return ok({ ids: kept, left: ids.length - kept.length });
};

const selected = async (
  ctx: ToolContext,
  ref: Reference,
  args: { ids?: string[]; query?: TransactionsQuery },
): Promise<Outcome<Matches>> => {
  const found = args.ids
    ? ok({ ids: args.ids, left: 0 })
    : await matching(ctx, ref, args.query ?? {});
  if (!found.ok) return found;
  const { ids, left } = found.value;
  if (ids.length > MAX_ROWS_PER_CALL)
    return refuse("too_many_rows", `More than ${MAX_ROWS_PER_CALL} transactions in one call`, {
      details: { limit: MAX_ROWS_PER_CALL },
    });
  if (!ids.length)
    return refuse(
      "not_found",
      left ? `No transactions match. ${leftNote(left)}` : "No transactions match",
    );
  return found;
};

const leftCounts = new WeakMap<object, number>();

const withLeft = (input: object, summary: string) => {
  const left = leftCounts.get(input);
  return left ? `${summary}. ${leftNote(left)}` : summary;
};

const skipNotes = new WeakMap<TransactionsEdit, string>();

const withoutSplitCategories = async (
  ctx: ToolContext,
  edit: TransactionsEdit,
): Promise<Outcome<TransactionsEdit>> => {
  const { edit: kept, skipped } = await skipSplitCategories(ctx.ledger, edit);
  if (!kept) return refuse("invalid_input", skippedNote(skipped));
  if (skipped.length) skipNotes.set(kept, skippedNote(skipped));
  return ok(kept);
};

export const updateTransactionsTool = commandTool<UpdateArgs, TransactionsEdit>({
  name: "update_transactions",
  title: "Update transactions",
  description: `Sets category, notes, tags, reviewed, spending flag, merchant, date or account on up to 500 transactions, by ids, query, or updates with a set per id. Overrides and moves survive sync. ${BANK_TEXT_NOTE}`,
  input: UPDATE,
  command: updateTransactions,
  effects: editEffect,
  async prepare(args, ctx) {
    const given = [args.ids, args.query, args.updates].filter((v) => v !== undefined).length;
    if (given !== 1) return refuse("invalid_input", "Give exactly one of ids, query or updates");
    const clear = args.clear_counts_as_spending === true;
    if (clear && (args.updates || args.set?.counts_as_spending !== undefined))
      return refuse(
        "invalid_input",
        "clear_counts_as_spending takes ids or query and no counts_as_spending",
      );
    if (!args.updates && !args.set && !clear)
      return refuse("invalid_input", "set is required with ids or query");
    const ref = await reference(ctx);
    if (args.updates) {
      const updates: RowEdit[] = [];
      for (const u of args.updates) {
        const edit = toEdit(ref, u.set);
        if (!edit.ok) return edit;
        updates.push({ id: u.id, ...edit.value });
      }
      return withoutSplitCategories(ctx, {
        ids: updates.map((u) => u.id),
        set: {},
        updates,
        today: ctx.today,
      });
    }
    const edit = toEdit(ref, args.set ?? {});
    if (!edit.ok) return edit;
    if (clear) edit.value.set = { ...edit.value.set, countAsSpending: null };
    const found = await selected(ctx, ref, args);
    if (!found.ok) return found;
    const kept = await withoutSplitCategories(ctx, {
      ids: found.value.ids,
      ...edit.value,
      today: ctx.today,
    } as TransactionsEdit);
    if (kept.ok) leftCounts.set(kept.value, found.value.left);
    return kept;
  },
  summary: (_, rows, input) =>
    withLeft(
      input,
      `Changed ${counted(rows, "transaction")}${skipNotes.has(input) ? `. ${skipNotes.get(input)}` : ""}`,
    ),
});

interface DeleteArgs {
  ids?: string[];
  query?: TransactionsQuery;
  unlink?: boolean;
}

export const deleteTransactionsTool = commandTool<DeleteArgs, TransactionsDeletion>({
  name: "delete_transactions",
  title: "Delete transactions",
  description: `Deletes up to 500 transactions by ids or query, with notes, tags and flags. Over 100 rows needs a dry run. Linked rows need unlink: true. Deleted rows stay gone after sync or a history import. Undo restores them. ${BANK_TEXT_NOTE}`,
  input: { ...SELECT, unlink: { kind: "boolean", optional: true } },
  command: deleteTransactions,
  async prepare(args, ctx) {
    if (!args.ids === !args.query) return refuse("invalid_input", "Give ids or query, not both");
    const found = await selected(ctx, await reference(ctx), args);
    if (!found.ok) return found;
    const { ids, left } = found.value;
    if (await tiedOutside(ctx, ids)) return fail(TIED_OUTSIDE);
    const input = {
      ids,
      ...(args.unlink ? { unlink: true } : {}),
      ...(await ctx.ledger.transactionLinks(ids)),
    };
    leftCounts.set(input, left);
    return ok(input);
  },
  summary: (_, __, input) => withLeft(input, `Deleted ${counted(input.ids.length, "transaction")}`),
});

interface LinkArgs {
  kind: "payback" | "transfer";
  action: "link" | "unlink";
  charge_id?: string;
  replace?: boolean;
  payback_id?: string;
  out_id?: string;
  in_id?: string;
}

const onStoredLink = async (args: LinkArgs, ctx: ToolContext) => {
  const ids = (found: (string | undefined)[]) => found.filter((id) => id !== undefined);
  if (args.kind !== "payback" || !args.payback_id) return { args, ties: [] };
  const paybacks = await ctx.ledger.copiesOf(args.payback_id);
  const stored = await ctx.ledger.storedPaybacks(paybacks);
  const shown = stored.find((l) => l.paybackId === args.payback_id) ?? stored[0];
  if (!shown) return { args, ties: [] };
  const charges = args.charge_id ? await ctx.ledger.copiesOf(args.charge_id) : [];
  const same = charges.includes(shown.chargeId);
  const found = same
    ? { ...args, charge_id: shown.chargeId, payback_id: shown.paybackId }
    : { ...args, existing_charge_id: (await ctx.ledger.copiesOf(shown.chargeId))[0] };
  const copy = stored.find((l) => l.paybackId !== found.payback_id)?.paybackId;
  return {
    args: { ...found, ...(copy && { copy_payback_id: copy }) },
    ties: ids(stored.flatMap((l) => [l.chargeId, l.paybackId])),
  };
};

export const linkTransactionsTool = commandTool<
  LinkArgs,
  LinkArgs & { charge_kind?: CategoryKind }
>({
  name: "link_transactions",
  title: "Link transactions",
  description: "Links or unlinks a payback to its charge, or the two sides of a transfer.",
  input: linkTransactionsArgs,
  command: linkTransactions,
  effects: linkEffect,
  prepare: async (args, ctx) => {
    const stored = await onStoredLink(args, ctx);
    const ends = [args.charge_id, args.payback_id, args.out_id, args.in_id].filter(
      (id) => id !== undefined,
    );
    if (await tiedOutside(ctx, [...ends, ...stored.ties])) return fail(TIED_OUTSIDE);
    const charge =
      args.kind === "payback" && args.charge_id
        ? await ctx.ledger.transactionById(args.charge_id)
        : null;
    const kind = charge?.categoryId ? await ctx.ledger.categoryKind(charge.categoryId) : null;
    return ok({ ...stored.args, ...(kind && { charge_kind: kind }) });
  },
  summary: ({ kind, action }) => `${action === "link" ? "Linked" : "Unlinked"} a ${kind}`,
});

interface SplitArgs {
  id: string;
  amount_cents?: number;
  lines?: { category: string | null; amount_cents?: number }[];
}

export const splitTransactionTool = commandTool<SplitArgs, SplitTransaction>({
  name: "split_transaction",
  title: "Split a transaction",
  description:
    "Splits one transaction into category lines that sum to its amount. The last line may omit amount_cents and takes the rest. lines: [] removes the split. amount_cents changes a manual row's amount.",
  input: {
    id: { kind: "id" },
    amount_cents: { kind: "cents", optional: true },
    lines: {
      kind: "list",
      optional: true,
      maxItems: MAX_SPLIT_LINES,
      of: {
        kind: "object",
        fields: {
          category: { kind: "ref", relation: "category", nullable: true },
          amount_cents: { kind: "cents", optional: true },
        },
      },
    },
  },
  command: splitTransaction,
  async prepare(args, ctx) {
    const row = await ctx.ledger.transactionById(args.id);
    const ref = await reference(ctx);
    const lines: NonNullable<SplitTransaction["lines"]> = [];
    for (const l of args.lines ?? []) {
      const found = l.category ? resolveMany(ref.categories, [l.category], "category") : ok([]);
      if (!found.ok) return found;
      lines.push({
        category_id: found.value[0] ?? null,
        ...(l.amount_cents === undefined ? {} : { amount_cents: l.amount_cents }),
      });
    }
    return ok({
      id: args.id,
      account: row?.accountId ?? "outside",
      ...(args.amount_cents === undefined ? {} : { amount_cents: args.amount_cents }),
      ...(args.lines ? { lines } : {}),
    });
  },
  summary: (_, rows) => `Changed ${counted(rows, "transaction")}`,
});
