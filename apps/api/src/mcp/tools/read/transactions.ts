import {
  type Account,
  bankHits,
  categoryRuleId,
  countedByParent,
  filterTransactions,
  type IsoMonth,
  inReviewQueue,
  invalidInput,
  listedSpentCents,
  neverPostedIds,
  type PaybackLink,
  pageLimit,
  paginate,
  paybackNet,
  personRows,
  readCursor,
  requireRef,
  rowTitle,
  type Snapshot,
  arg as s,
  sourceMerchantOf,
  type Transaction,
  type TransactionQuery,
  transactionObject,
  wantedCategoryIds,
} from "@finances/core";
import { withMergedAccounts } from "../../../merged-accounts.ts";
import { filedUnder } from "../write/refs.ts";
import { ofOneMerchant, onScreen, snapshotFor } from "./listed.ts";
import { accountNames, loadReference } from "./load.ts";
import { activityOfRule } from "./pages.ts";
import { searched } from "./searched.ts";
import { CURRENCY, FORMAT, PAGING, pageOf, readTool, THIRD_PARTY_TEXT } from "./tool.ts";

const MAX_IDS = 200;
// The total covers every match, so a search reads them all and pages what it returns.
const EVERY_ROW = 1_000_000;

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

export const netCost = s.obj({
  gross_cents: s.cents(),
  paid_back_cents: s.cents(),
  net_cents: s.cents(),
});

const row = s.obj({
  ...fields,
  category_id: s.nullable(s.str()),
  category_name: s.nullable(s.str()),
  source_merchant: s.opt(s.str()),
  notes: s.opt(s.str()),
  links: s.opt(links),
  payback: s.opt(netCost),
  rule_id: s.opt(s.str()),
  raw_description: s.opt(s.str()),
  counterparty: s.opt(s.str()),
  provider_category: s.opt(s.str()),
  category_confidence: s.opt(s.str()),
  category_from_user: s.opt(s.bool()),
  count_as_spending: s.opt(s.bool()),
  never_posted: s.opt(s.bool()),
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
  except_account: s.describe(s.opt(s.arr(s.str(), 50)), "Leaves out these accounts."),
  except_category: s.describe(
    s.opt(s.arr(s.str(), 50)),
    'Leaves out these categories. A split row stays if a part is outside them. "Uncategorized" names rows with none.',
  ),
  except_tag: s.describe(s.opt(s.arr(s.str(), 50)), "Leaves out rows with any of these tags."),
  merchants: s.describe(s.opt(s.arr(s.str(), 50)), "Only these merchants, by exact name."),
  except_merchants: s.describe(s.opt(s.arr(s.str(), 50)), "Leaves out these merchants."),
  amount: s.describe(
    s.opt(s.obj({ min_cents: s.opt(s.cents()), max_cents: s.opt(s.cents()) })),
    "Bounds on the size of the amount, in cents, ignoring sign.",
  ),
  merchant: s.describe(s.opt(s.str()), "One merchant, by its exact name."),
  person: s.opt(s.str()),
  rule: s.describe(s.opt(s.str()), "Rows a rule id set, as its page lists them"),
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
  counted_month: s.describe(s.opt(s.month()), "Only what this month counts, with its total"),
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

const ruleOf = (snapshot: Snapshot, t: Transaction) => {
  const rule = t.splits ? null : categoryRuleId(snapshot.rules ?? [], t);
  return rule ? { rule_id: rule } : {};
};

export const paidBackOf = (snapshot: Snapshot) => {
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  return (t: Transaction) => {
    const net = paybackNet(t, snapshot.paybackLinks ?? [], byId);
    return net
      ? {
          payback: {
            gross_cents: net.grossCents,
            paid_back_cents: net.paybackCents,
            net_cents: net.netCents,
          },
        }
      : {};
  };
};

const inCountedList = (
  snapshot: Snapshot,
  rows: Transaction[],
  month: IsoMonth,
  query: Pick<TransactionQuery, "categoryIds" | "exceptCategoryIds" | "text">,
  accounts: readonly Account[],
) => {
  const institutions = new Map(accounts.map((a) => [a.id, a.institution]));
  const counted = countedByParent(snapshot, [month]);
  return filterTransactions(
    rows.filter((t) => counted.has(t.id)),
    query,
    snapshot.categories,
    { titleOf: (t) => rowTitle(t, institutions.get(t.accountId)).title },
  );
};

const toRow = (snapshot: Snapshot, detailed: boolean, inBank?: ReadonlyMap<string, unknown>) => {
  const paidBack = paidBackOf(snapshot);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const unposted = neverPostedIds(snapshot);
  return (t: Transaction) => ({
    id: t.id,
    date: t.date,
    account_id: t.accountId,
    merchant: t.merchant,
    ...(sourceMerchantOf(t) === t.merchant ? {} : { source_merchant: sourceMerchantOf(t) }),
    amount_cents: t.amountCents,
    category_id: t.categoryId,
    category_name: t.categoryId ? (names.get(t.categoryId) ?? null) : null,
    tag_ids: t.tagIds ?? [],
    reviewed: t.reviewed,
    pending: t.pending,
    ...(t.notes === "" ? {} : { notes: t.notes }),
    ...pairsOf(snapshot, t.id),
    ...paidBack(t),
    // A split or excluded charge does not count as its row reads, so both always show.
    ...(t.countAsSpending === undefined ? {} : { count_as_spending: t.countAsSpending }),
    ...(unposted.has(t.id) ? { count_as_spending: false, never_posted: true } : {}),
    ...(t.splits
      ? {
          splits: t.splits.map((l) => ({
            category_id: l.categoryId,
            category_name: l.categoryId ? (names.get(l.categoryId) ?? null) : null,
            amount_cents: l.amountCents,
          })),
        }
      : {}),
    ...(!detailed && inBank?.has(t.id) ? { raw_description: t.rawDescription } : {}),
    ...(detailed
      ? {
          raw_description: t.rawDescription,
          ...(t.counterparty ? { counterparty: t.counterparty } : {}),
          ...(t.providerCategory ? { provider_category: t.providerCategory } : {}),
          ...(t.categoryConfidence ? { category_confidence: t.categoryConfidence } : {}),
          category_from_user: t.categoryFromUser === true,
          ...ruleOf(snapshot, t),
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
  description: `Finds transactions by text, account, category, tag, amount, date, direction and review state, newest first. text also matches word starts in the bank's description, which writes by query skip unless include_bank_text is true. For a total, use spent_total_cents instead of adding rows. Accounts, categories and tags take an id or name. ${THIRD_PARTY_TEXT}`,
  input,
  output: s.obj({
    currency: s.str(),
    spent_total_cents: s.describe(
      s.cents(),
      "Counted spending across every match, not only this page: paybacks netted, excluded rows and transfers left out, only the filtered categories' lines.",
    ),
    ...pageOf(row),
  }),
  async run(args, ctx) {
    const { cursor, limit: asked, response_format: format, ...filters } = args;
    const query = JSON.stringify(filters);
    const offset = readCursor(cursor, query);
    const limit = pageLimit(asked);
    const answer = async (
      found: Transaction[],
      categories: Pick<TransactionQuery, "categoryIds" | "exceptCategoryIds"> = {},
    ) => {
      const snapshot = await snapshotFor(ctx, found);
      const listed = args.ids ? found : onScreen(snapshot, found, args.direction);
      const named = args.merchant;
      const ofName = args.ids || !named ? listed : ofOneMerchant(listed, named);
      const theirs =
        args.ids || args.person === undefined
          ? undefined
          : new Set(personRows(snapshot, args.person).map((t) => t.id));
      const ofPerson = theirs ? ofName.filter((t) => theirs.has(t.id)) : ofName;
      const set =
        args.ids || args.rule === undefined
          ? undefined
          : new Set((await activityOfRule(ctx, args.rule)).rows.map((t) => t.id));
      const ofRule = set ? ofPerson.filter((t) => set.has(t.id)) : ofPerson;
      const month = args.counted_month;
      const matched = month
        ? inCountedList(
            snapshot,
            ofRule,
            month,
            { ...categories, ...(args.text ? { text: args.text } : {}) },
            await ctx.ledger.accounts(),
          )
        : ofRule;
      const inBank = bankHits(matched, args.text, snapshot.categories);
      const present = toRow(snapshot, format === "detailed", inBank);
      const page = matched.slice(offset, offset + limit + 1).map(present);
      return {
        currency: CURRENCY,
        spent_total_cents: listedSpentCents(
          snapshot,
          matched,
          wantedCategoryIds(categories, snapshot.categories),
        ),
        ...paginate(page, { limit, offset, query }),
      };
    };
    if (args.ids) {
      const found = await Promise.all(args.ids.map((id) => ctx.ledger.transactionById(id)));
      return answer(found.filter((t) => t !== null));
    }
    if (args.from && args.to && args.from > args.to)
      throw invalidInput("from is after to", "Pass from on or before to.", {
        from: "2030-01-01",
        to: "2030-01-31",
      });
    const reference = await loadReference(ctx);
    const accounts = await ctx.ledger.accounts();
    const named = resolveAll(args.account, accountNames(accounts), "account");
    const accountIds = named && withMergedAccounts(accounts, named);
    const exceptNamed = resolveAll(args.except_account, accountNames(accounts), "account");
    const exceptAccountIds = exceptNamed && withMergedAccounts(accounts, exceptNamed);
    const filed = filedUnder(reference.categories);
    const categoryIds = resolveAll(args.category, filed, "category");
    const exceptCategoryIds = resolveAll(args.except_category, filed, "category");
    const categories = {
      ...(categoryIds ? { categoryIds } : {}),
      ...(exceptCategoryIds ? { exceptCategoryIds } : {}),
    };
    const tagIds = resolveAll(args.tag, reference.tags ?? [], "tag");
    const exceptTagIds = resolveAll(args.except_tag, reference.tags ?? [], "tag");
    const matched = await searched(ctx, {
      limit: EVERY_ROW,
      ...(args.text && !args.counted_month ? { text: args.text } : {}),
      ...(accountIds ? { accountIds } : {}),
      ...(args.counted_month ? {} : categories),
      ...(tagIds ? { tagIds } : {}),
      ...(exceptAccountIds ? { exceptAccountIds } : {}),
      ...(exceptTagIds ? { exceptTagIds } : {}),
      ...(args.merchants ? { merchants: args.merchants } : {}),
      ...(args.except_merchants ? { exceptMerchants: args.except_merchants } : {}),
      ...(args.amount?.min_cents === undefined ? {} : { minCents: args.amount.min_cents }),
      ...(args.amount?.max_cents === undefined ? {} : { maxCents: args.amount.max_cents }),
      ...(args.direction ? { direction: args.direction } : {}),
      ...(args.from ? { from: args.from } : {}),
      ...(args.to ? { to: args.to } : {}),
      ...(args.reviewed === undefined ? {} : { reviewed: args.reviewed }),
      ...(args.include_closed === false ? { openOnly: true } : {}),
      ...(args.unmatched === undefined ? {} : { unmatched: args.unmatched }),
    });
    return answer(args.reviewed === false ? matched.filter(inReviewQueue) : matched, categories);
  },
});
