import {
  accountFilterOptions,
  asPart,
  bankHits,
  categoryParts,
  dayTotals,
  filterTransactions,
  isExcluded,
  isIsoMonth,
  isRangeInOrder,
  isSplit,
  listedRows,
  listedSpentCents,
  MAX_ROWS_PER_CALL,
  neverPostedIds,
  paybackNet,
  reviewQueue,
  type Snapshot,
  type Transaction,
  type TransactionQuery,
  wantedCategoryIds,
  withDefaults,
} from "@finances/core";
import { iconFor } from "./category-icon.ts";
import { categorySections } from "./category-sections.ts";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { countedRows } from "./counted-rows.ts";
import { datePresets, isRealIsoDate } from "./date-presets.ts";
import { dateInputLabel, longDay, monthLabel, shortDay } from "./dates.ts";
import { groupByDay } from "./group-by-day.ts";
import { initials } from "./initials.ts";
import { listTotalFigure } from "./list-total.ts";
import { transferIds } from "./paybacks.ts";
import { peopleNamed } from "./person.ts";
import { inTone, type Text, titles, toneName } from "./row.ts";
import { exceptLabel, isEmptyQuery, knownIdsOnly, UNCATEGORIZED } from "./transaction-filters.ts";
import { txAmount } from "./tx-amount.ts";

interface Heading {
  shown: ReadonlyMap<string, number>;
  partial: ReadonlySet<string>;
}

export const listRows = (
  { snapshot, accounts, money, today }: Prepared,
  inReview: ReadonlySet<string>,
) => {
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
      date: shortDay(tx.date, today),
      icon: category ? iconFor(snapshot.categories, category.name, category.group) : null,
      initials: initials(name.title),
      logoUrl: tx.logoUrl ?? null,
      reviewed: tx.reviewed,
      inReview: inReview.has(tx.id),
      pending: tx.pending,
      excluded,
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

const iconForLogo = <Row extends { icon: string | null; logoUrl: string | null }>(row: Row): Row =>
  row.icon ? { ...row, logoUrl: null } : row;

export const total = ({ money }: Prepared, cents: number): Text | null =>
  cents === 0 ? null : { text: money.formatNet(cents), tone: inTone(cents < 0) };

const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

const isIdList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((id) => typeof id === "string");

const queryOf = ({ query: asked }: Params): TransactionQuery => {
  if (typeof asked !== "object" || asked === null) return {};
  const q = asked as Record<string, unknown>;
  const query: TransactionQuery = {};
  if (isText(q.text)) query.text = q.text;
  for (const key of ["accountIds", "tagIds", "merchants"] as const)
    if (isList(q[key])) query[key] = q[key];
  for (const key of ["exceptAccountIds", "exceptTagIds", "exceptMerchants"] as const)
    if (isList(q[key])) query[key] = q[key];
  for (const key of ["categoryIds", "exceptCategoryIds"] as const)
    if (isIdList(q[key])) query[key] = q[key];
  if (Number.isInteger(q.minCents)) query.minCents = q.minCents as number;
  if (Number.isInteger(q.maxCents)) query.maxCents = q.maxCents as number;
  if (isText(q.from) && isRealIsoDate(q.from)) query.from = q.from;
  if (isText(q.to) && isRealIsoDate(q.to) && isRangeInOrder(query.from, q.to)) query.to = q.to;
  if (typeof q.reviewed === "boolean") query.reviewed = q.reviewed;
  if (q.direction === "in" || q.direction === "out") query.direction = q.direction;
  return query;
};

const filtersOf = (view: Prepared, asked: TransactionQuery) => {
  const { snapshot, today, money } = view;
  const tags = snapshot.tags ?? [];
  const accounts = accountFilterOptions(
    { accounts: view.accounts, transactions: snapshot.transactions },
    asked.accountIds ?? asked.exceptAccountIds,
  );
  const query = knownIdsOnly(asked, {
    accountIds: new Set(accounts.flatMap((a) => a.accountIds)),
    categoryIds: new Set([UNCATEGORIZED.id, ...snapshot.categories.map((c) => c.id)]),
    tagIds: new Set(tags.map((t) => t.id)),
  });
  const presets = datePresets(today);
  const nameOf = (ids: string[], known: { id: string; name: string }[], word: string) =>
    ids.length > 1
      ? `${ids.length} ${word}`
      : ([...known, UNCATEGORIZED].find((k) => k.id === ids[0])?.name ?? `1 ${word}`);
  const single = (known: { id: string; name: string }[]) =>
    [...known, UNCATEGORIZED].map((k) => ({ name: k.name, ids: [k.id] }));
  const accountOptions = accounts.map((a) => ({ name: a.name, ids: a.accountIds }));
  const account = accounts.find(
    (a) =>
      a.accountIds.length === query.accountIds?.length &&
      a.accountIds.every((id) => query.accountIds?.includes(id)),
  );
  const preset = presets.find((p) => p.from === query.from && p.to === query.to);
  const range = [
    query.from ? dateInputLabel(query.from) : null,
    query.to ? dateInputLabel(query.to) : null,
  ];
  const thisYear = `, ${today.slice(0, 4)}`;
  const [from, to] = range.map((d) => d?.replace(thisYear, "") ?? null);
  const dates = from && to ? `${from} to ${to}` : from ? `From ${from}` : to ? `To ${to}` : null;
  const chips = [
    query.accountIds && {
      key: "accountIds",
      label: account?.name ?? `${query.accountIds.length} accounts`,
    },
    query.categoryIds && {
      key: "categoryIds",
      label: nameOf(query.categoryIds, snapshot.categories, "categories"),
    },
    query.tagIds && { key: "tagIds", label: `#${nameOf(query.tagIds, tags, "tags")}` },
    query.merchants && {
      key: "merchants",
      label:
        query.merchants.length > 1 ? `${query.merchants.length} merchants` : query.merchants[0],
    },
    query.exceptAccountIds && {
      key: "exceptAccountIds",
      label: exceptLabel(query.exceptAccountIds, accountOptions),
    },
    query.exceptCategoryIds && {
      key: "exceptCategoryIds",
      label: exceptLabel(query.exceptCategoryIds, single(snapshot.categories)),
    },
    query.exceptTagIds && {
      key: "exceptTagIds",
      label: exceptLabel(query.exceptTagIds, single(tags)),
    },
    query.exceptMerchants && {
      key: "exceptMerchants",
      label: exceptLabel(
        query.exceptMerchants,
        query.exceptMerchants.map((name) => ({ name, ids: [name] })),
      ),
    },
    query.direction && { key: "direction", label: query.direction === "in" ? "In" : "Out" },
    query.reviewed === false && { key: "reviewed", label: "To review" },
    query.minCents !== undefined && {
      key: "minCents",
      label: `Min ${money.formatCents(query.minCents)}`,
    },
    query.maxCents !== undefined && {
      key: "maxCents",
      label: `Max ${money.formatCents(query.maxCents)}`,
    },
    dates && { key: "dates", label: preset?.name ?? dates },
  ].filter((c) => !!c);
  return {
    query,
    active: !isEmptyQuery(query),
    chips,
    accounts,
    categories: snapshot.categories.map((c) => ({ id: c.id, name: c.name })),
    tags: tags.map((t) => ({ id: t.id, name: t.name })),
    presets: presets.map((p) => ({
      ...p,
      selected: query.from === p.from && query.to === p.to,
    })),
  };
};

const listed = (
  view: Prepared,
  query: TransactionQuery,
  month: string | null,
  older: Transaction[],
) => {
  const { snapshot, accounts } = view;
  const title = titles(accounts);
  const inReview = new Set(reviewQueue(snapshot).map((i) => i.transaction.id));
  const source: Snapshot["transactions"] = month
    ? countedRows(snapshot, month)
    : older.length
      ? [...snapshot.transactions, ...older]
      : snapshot.transactions;
  const rows = filterTransactions(listedRows(snapshot, source), query, snapshot.categories, {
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
  limit: number,
  categoryIds: string[] | undefined,
  asked: string | undefined,
) => {
  const { snapshot, money } = view;
  const options = { whole: money.whole, categoryIds };
  const parts = categoryParts(snapshot, rows, categoryIds);
  const draw = listRows(view, inReview);
  const title = titles(view.accounts);
  const hits = bankHits(rows, asked, snapshot.categories, { titleOf: (t) => title(t).title });
  const row = (t: Transaction, figures: Heading) => {
    const part = parts.get(t.id);
    const drawn = part
      ? draw(asPart(t, part), { ...figures, partial: new Set() })
      : draw(t, figures);
    const hit = hits.get(t.id);
    return hit ? { ...drawn, hit } : drawn;
  };
  if (grouping === "category")
    return categorySections(snapshot, rows, options).map((s) => ({
      key: s.group.key,
      title: s.group.name,
      count: s.group.count,
      total: total(view, s.group.cents),
      rows: s.items.map((t) => row(t, s)),
    }));
  let listedCount = 0;
  const shown = groupByDay(rows).filter((g) => {
    const wanted = listedCount < limit;
    listedCount += g.items.length;
    return wanted;
  });
  const days = dayTotals(
    snapshot,
    shown.flatMap((g) => g.items),
    options,
  );
  return shown.map((g) => ({
    key: g.date,
    title: longDay(g.date, view.today),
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
  const { rows, inReview } = listed(view, filters.query, month, context.older ?? []);
  const spent = month
    ? listedSpentCents(snapshot, rows, wantedCategoryIds(filters.query, snapshot.categories))
    : 0;
  const limit = typeof params.limit === "number" ? params.limit : Number.POSITIVE_INFINITY;
  const { text: asked } = filters.query;
  const categoryIds = wantedCategoryIds(filters.query, snapshot.categories);
  const icons = withDefaults(snapshot.preferences ?? {}).categoryIcons;
  const groups = groupsOf(view, rows, grouping, inReview, limit, categoryIds, asked).map(
    (group) => ({ ...group, rows: icons ? group.rows.map(iconForLogo) : group.rows }),
  );
  const more = grouping === "day" && groups.flatMap((g) => g.rows).length < rows.length;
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
    more,
    empty: groups.length === 0 ? "No results" : null,
    people: peopleNamed(view, filters.query.text),
    ...(month ? {} : listTotalFigure(view, filters.query, rows, grouping === "category", params)),
  };
};

const onScreen = ({ snapshot, money }: Prepared, rows: Transaction[], params: Params) => {
  if (params.group !== "category") return groupByDay(rows).flatMap((day) => day.items);
  const closed = new Set(isList(params.collapsed) ? params.collapsed : []);
  const open = categorySections(snapshot, rows, { whole: money.whole })
    .filter((s) => !closed.has(s.group.key))
    .flatMap((s) => s.items);
  return [...new Set(open)];
};

export const transactionPicks: View = (context, params: Params = {}) => {
  const view = prepare(context, params);
  const { query, active } = filtersOf(view, queryOf(params));
  const found = listed(view, query, null, context.older ?? []).rows;
  const rows = onScreen(view, found, params);
  const ids = rows.map((t) => t.id);
  return {
    ids,
    splits: rows.filter(isSplit).map((t) => t.id),
    all: active && ids.length > 0 && ids.length <= MAX_ROWS_PER_CALL,
    limit: MAX_ROWS_PER_CALL,
    full: `${MAX_ROWS_PER_CALL} is the most at once`,
  };
};
