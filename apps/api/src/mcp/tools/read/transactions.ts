import {
  invalidInput,
  type PaybackLink,
  pageLimit,
  paginate,
  readCursor,
  requireRef,
  type Snapshot,
  arg as s,
  type Transaction,
  transactionObject,
} from "@finances/core";
import { withMergedAccounts } from "../../../merged-accounts.ts";
import { accountNames, loadReference } from "./load.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const MAX_IDS = 200;

const fields = s.pick(transactionObject, {
  id: "id",
  date: "date",
  account_id: "accountId",
  merchant: "merchant",
  amount_cents: "amountCents",
  tag_ids: "tagIds",
  reviewed: "syncedReviewed",
  pending: "pending",
});

const links = s.obj({
  transfer_with: s.opt(s.str()),
  payback_for: s.opt(s.str()),
  paid_back_by: s.opt(s.arr(s.str())),
});

const row = s.obj({
  ...fields,
  category_id: s.nullable(s.str()),
  category_name: s.nullable(s.str()),
  notes: s.opt(s.str()),
  links: s.opt(links),
  raw_description: s.opt(s.str()),
  counterparty: s.opt(s.str()),
  provider_category: s.opt(s.str()),
  category_confidence: s.opt(s.str()),
  category_from_user: s.opt(s.bool()),
  count_as_spending: s.opt(s.bool()),
  splits: s.opt(
    s.arr(
      s.obj({
        category_id: s.nullable(s.str()),
        category_name: s.nullable(s.str()),
        amount_cents: s.cents(),
      }),
    ),
  ),
});

const input = s.obj({
  text: s.describe(
    s.opt(s.str()),
    "Matches merchant, notes, counterparty, category name or an amount.",
  ),
  account: s.describe(s.opt(s.arr(s.str(), 50)), "Account ids or names."),
  category: s.describe(s.opt(s.arr(s.str(), 50)), "Category ids or names."),
  tag: s.describe(s.opt(s.arr(s.str(), 50)), "Tag ids or names."),
  amount: s.describe(
    s.opt(s.obj({ min_cents: s.opt(s.cents()), max_cents: s.opt(s.cents()) })),
    "Bounds on the size of the amount, in cents, ignoring sign.",
  ),
  direction: s.opt(s.oneOf(["in", "out"])),
  from: s.opt(s.date()),
  to: s.opt(s.date()),
  reviewed: s.opt(s.bool()),
  unmatched: s.describe(
    s.opt(s.bool()),
    "True finds rows left unmatched when a bank account joined its imported history.",
  ),
  include_closed: s.describe(
    s.opt(s.bool()),
    "Defaults to true. False hides rows of closed accounts unless an account is named.",
  ),
  ids: s.describe(
    s.opt(s.arr(s.str(), MAX_IDS)),
    "Look up these transaction ids. Other filters are ignored.",
  ),
  ...PAGING,
  response_format: FORMAT,
});

const pairsOf = (snapshot: Snapshot, id: string) => {
  const transfer = snapshot.transferPairs?.find((p) => p.outId === id || p.inId === id);
  const charge = (snapshot.paybackLinks ?? []).filter((l: PaybackLink) => l.chargeId === id);
  const payback = (snapshot.paybackLinks ?? []).find((l: PaybackLink) => l.paybackId === id);
  const found = {
    ...(transfer ? { transfer_with: transfer.outId === id ? transfer.inId : transfer.outId } : {}),
    ...(payback ? { payback_for: payback.chargeId } : {}),
    ...(charge.length > 0 ? { paid_back_by: charge.map((l) => l.paybackId) } : {}),
  };
  return Object.keys(found).length > 0 ? { links: found } : {};
};

const toRow = (snapshot: Snapshot, detailed: boolean) => {
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  return (t: Transaction) => ({
    id: t.id,
    date: t.date,
    account_id: t.accountId,
    merchant: t.merchant,
    amount_cents: t.amountCents,
    category_id: t.categoryId,
    category_name: t.categoryId ? (names.get(t.categoryId) ?? null) : null,
    tag_ids: t.tagIds ?? [],
    reviewed: t.reviewed,
    pending: t.pending,
    ...(t.notes === "" ? {} : { notes: t.notes }),
    ...pairsOf(snapshot, t.id),
    ...(detailed
      ? {
          raw_description: t.rawDescription,
          ...(t.counterparty ? { counterparty: t.counterparty } : {}),
          ...(t.providerCategory ? { provider_category: t.providerCategory } : {}),
          ...(t.categoryConfidence ? { category_confidence: t.categoryConfidence } : {}),
          category_from_user: t.categoryFromUser === true,
          ...(t.countAsSpending === undefined ? {} : { count_as_spending: t.countAsSpending }),
          ...(t.splits
            ? {
                splits: t.splits.map((l) => ({
                  category_id: l.categoryId,
                  category_name: l.categoryId ? (names.get(l.categoryId) ?? null) : null,
                  amount_cents: l.amountCents,
                })),
              }
            : {}),
        }
      : {}),
  });
};

const resolveAll = (
  refs: readonly string[] | undefined,
  named: { id: string; name: string }[],
  what: string,
) => refs?.map((ref) => requireRef(ref, named, what));

export const searchTransactions = readTool({
  name: "search_transactions",
  title: "Search transactions",
  description: `Finds transactions by text, account, category, tag, amount, date, direction and review state. Newest first. Accounts, categories and tags may be given by id or name. ${THIRD_PARTY_TEXT}`,
  input,
  output: s.obj({ currency: s.str(), ...pageOf(row) }),
  async run(args, ctx) {
    const snapshot = await loadReference(ctx);
    const present = toRow(snapshot, args.response_format === "detailed");
    const { cursor, limit: asked, response_format: _format, ...filters } = args;
    const query = JSON.stringify(filters);
    const offset = readCursor(cursor, query);
    const limit = pageLimit(asked);
    if (args.ids) {
      const found = await Promise.all(args.ids.map((id) => ctx.ledger.transactionById(id)));
      const rows = found.flatMap((t) => (t ? [present(t)] : [])).slice(offset);
      return { currency: CURRENCY, ...paginate(rows, { limit, offset, query }) };
    }
    if (args.from && args.to && args.from > args.to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-01-31",
      });
    const accounts = await ctx.ledger.accounts();
    const named = resolveAll(args.account, accountNames(accounts), "account");
    const accountIds = named && withMergedAccounts(accounts, named);
    const categoryIds = resolveAll(args.category, snapshot.categories, "category");
    const tagIds = resolveAll(args.tag, snapshot.tags ?? [], "tag");
    const fetched = await ctx.ledger.transactions({
      limit: limit + 1,
      offset,
      ...(args.text ? { text: args.text } : {}),
      ...(accountIds ? { accountIds } : {}),
      ...(categoryIds ? { categoryIds } : {}),
      ...(tagIds ? { tagIds } : {}),
      ...(args.amount?.min_cents === undefined ? {} : { minCents: args.amount.min_cents }),
      ...(args.amount?.max_cents === undefined ? {} : { maxCents: args.amount.max_cents }),
      ...(args.direction ? { direction: args.direction } : {}),
      ...(args.from ? { from: args.from } : {}),
      ...(args.to ? { to: args.to } : {}),
      ...(args.reviewed === undefined ? {} : { reviewed: args.reviewed }),
      ...(args.include_closed === false ? { openOnly: true } : {}),
      ...(args.unmatched === undefined ? {} : { unmatched: args.unmatched }),
    });
    return { currency: CURRENCY, ...paginate(fetched.map(present), { limit, offset, query }) };
  },
});
