import {
  accountFilterOptions,
  countedSpentCents,
  dayTotals,
  filterTransactions,
  isExcluded,
  isIsoMonth,
  isRangeInOrder,
  neverPostedIds,
  paybackNet,
  reviewQueue,
  type Snapshot,
  type Transaction,
  type TransactionQuery,
} from "@finances/core";
import { iconFor } from "./category-icon.ts";
import { categorySections } from "./category-sections.ts";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { countedRows } from "./counted-rows.ts";
import { datePresets, isRealIsoDate } from "./date-presets.ts";
import { longDay, monthLabel } from "./dates.ts";
import { groupByDay } from "./group-by-day.ts";
import { initials } from "./initials.ts";
import { transferIds } from "./paybacks.ts";
import { inTone, type Text, titles, toneName } from "./row.ts";
import { isEmptyQuery, knownIdsOnly, withoutPostedTwins } from "./transaction-filters.ts";
import { txAmount } from "./tx-amount.ts";

interface Heading {
  shown: ReadonlyMap<string, number>;
  partial: ReadonlySet<string>;
}

const listRows = ({ snapshot, accounts, money }: Prepared, inReview: ReadonlySet<string>) => {
  const title = titles(accounts);
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const tagNames = new Map((snapshot.tags ?? []).map((t) => [t.id, t.name]));
  const transfers = transferIds(snapshot.transferPairs);
  const unposted = neverPostedIds(snapshot);
  const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
  const links = snapshot.paybackLinks ?? [];
  return (tx: Transaction, { shown, partial }: Heading) => {
    const category = tx.categoryId ? categories.get(tx.categoryId) : undefined;
    const excluded = isExcluded(tx);
    const neverPosted = unposted.has(tx.id);
    const isTransfer = transfers.has(tx.id);
    const net = paybackNet(tx, links, byId);
    const shownCents = shown.get(tx.id);
    const shownAsNet = partial.has(tx.id);
    const amount = txAmount(
      money,
      tx,
      category,
      isTransfer,
      shownAsNet ? undefined : shownCents,
      excluded || neverPosted || (shownCents === undefined && category?.kind !== "income"),
    );
    const name = title(tx);
    return {
      id: tx.id,
      ...name,
      icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
      initials: initials(name.title),
      logoUrl: tx.logoUrl ?? null,
      reviewed: tx.reviewed,
      inReview: inReview.has(tx.id),
      pending: tx.pending,
      tags: [
        ...(neverPosted ? ["Never posted"] : tx.pending ? ["Pending"] : []),
        ...(excluded ? ["Excluded"] : []),
        ...(isTransfer && category?.kind !== "transfer" ? ["Transfer"] : []),
        ...(net ? [`Paid back ${money.formatCents(net.paybackCents)}`] : []),
        ...(tx.tagIds ?? []).map((id) => `#${tagNames.get(id) ?? id}`),
      ],
      category: {
        text: tx.splits ? "Split" : (category?.name ?? "Uncategorized"),
        tone: category || tx.splits ? ("muted" as const) : ("caution" as const),
      },
      amount: { text: amount.text, tone: toneName(amount.tone) },
      net: net
        ? {
            label: "Net",
            value: money.formatCents(
              shownAsNet && shownCents !== undefined ? -shownCents : net.netCents,
            ),
          }
        : null,
    };
  };
};

const total = ({ money }: Prepared, cents: number): Text | null =>
  cents === 0 ? null : { text: money.formatNet(cents), tone: inTone(cents < 0) };

const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

const queryOf = ({ query: asked }: Params): TransactionQuery => {
  if (typeof asked !== "object" || asked === null) return {};
  const q = asked as Record<string, unknown>;
  const query: TransactionQuery = {};
  if (isText(q.text)) query.text = q.text;
  for (const key of ["accountIds", "categoryIds", "tagIds"] as const)
    if (isList(q[key])) query[key] = q[key];
  if (Number.isInteger(q.minCents)) query.minCents = q.minCents as number;
  if (Number.isInteger(q.maxCents)) query.maxCents = q.maxCents as number;
  if (isText(q.from) && isRealIsoDate(q.from)) query.from = q.from;
  if (isText(q.to) && isRealIsoDate(q.to) && isRangeInOrder(query.from, q.to)) query.to = q.to;
  if (typeof q.reviewed === "boolean") query.reviewed = q.reviewed;
  if (q.direction === "in" || q.direction === "out") query.direction = q.direction;
  return query;
};

const filtersOf = (view: Prepared, asked: TransactionQuery) => {
  const { snapshot, today } = view;
  const tags = snapshot.tags ?? [];
  const accounts = accountFilterOptions(
    { accounts: view.accounts, transactions: snapshot.transactions },
    asked.accountIds,
  );
  const query = knownIdsOnly(asked, {
    accountIds: new Set(accounts.flatMap((a) => a.accountIds)),
    categoryIds: new Set(snapshot.categories.map((c) => c.id)),
    tagIds: new Set(tags.map((t) => t.id)),
  });
  return {
    query,
    active: !isEmptyQuery(query),
    accounts,
    categories: snapshot.categories.map((c) => ({ id: c.id, name: c.name })),
    tags: tags.map((t) => ({ id: t.id, name: t.name })),
    presets: datePresets(today).map((p) => ({
      ...p,
      selected: query.from === p.from && query.to === p.to,
    })),
  };
};

const listed = (view: Prepared, query: TransactionQuery, month: string | null) => {
  const { snapshot, accounts } = view;
  const title = titles(accounts);
  const inReview = new Set(reviewQueue(snapshot).map((i) => i.transaction.id));
  const source: Snapshot["transactions"] = month
    ? countedRows(snapshot, month)
    : snapshot.transactions;
  const rows = filterTransactions(withoutPostedTwins(source), query, snapshot.categories, {
    titleOf: (t) => title(t).title,
    reviewQueueIds: inReview,
  });
  return { rows, inReview };
};

const groupsOf = (
  view: Prepared,
  rows: Transaction[],
  grouping: "day" | "category",
  inReview: ReadonlySet<string>,
) => {
  const { snapshot, money } = view;
  const options = { whole: money.whole };
  const row = listRows(view, inReview);
  if (grouping === "category")
    return categorySections(snapshot, rows, options).map((s) => ({
      key: s.group.key,
      title: s.group.name,
      count: s.group.count,
      total: total(view, s.group.cents),
      rows: s.items.map((t) => row(t, s)),
    }));
  const days = dayTotals(snapshot, rows, options);
  return groupByDay(rows).map((g) => ({
    key: g.date,
    title: longDay(g.date),
    count: null,
    total: total(view, days.totals.get(g.date) ?? 0),
    rows: g.items.map((t) => row(t, { shown: days.rows, partial: days.partial })),
  }));
};

export const transactions: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { snapshot, money } = view;
  const filters = filtersOf(view, queryOf(params));
  const counted = text(params, "counted");
  const month = counted && isIsoMonth(counted) ? counted : null;
  const grouping = text(params, "group") === "category" ? "category" : "day";
  const { rows, inReview } = listed(view, filters.query, month);
  const spent = month
    ? countedSpentCents(
        snapshot,
        rows.map((t) => t.id),
        month,
      )
    : 0;
  const groups = groupsOf(view, rows, grouping, inReview);
  return {
    title: "Transactions",
    toReview: inReview.size > 0 ? `${inReview.size} to review` : null,
    scope: month
      ? {
          month,
          label: `Spent in ${monthLabel(month)}`,
          value: money.formatNet(spent),
          tone: inTone(spent < 0),
          chip: monthLabel(month),
        }
      : null,
    filters,
    grouping,
    groups,
    empty: groups.length === 0 ? "No results" : null,
  };
};
