import {
  accountHoldings,
  accountLead,
  accountRowIds,
  accountTransactions,
  changeOf,
  closableByHand,
  dayTotals,
  formatPercent,
  isImportedTotal,
  MAX_ACCOUNT_NAME,
  reviewQueue,
  type Snapshot,
  sharesLabel,
  type Transaction,
} from "@finances/core";
import { accountReturns, holdingDetail } from "./account-returns.ts";
import { accountAge, balanceText, identity, spark } from "./account-row.ts";
import { netWorthRead, read, type Sources, sharedReads, sources } from "./account-sources.ts";
import { ACCOUNT_TYPES } from "./account-types.ts";
import { actorView, historySummary, nameLookup } from "./activity/log.ts";
import { oneOf, type Prepared, prepare, text, type View } from "./context.ts";
import { longDay, shortDate } from "./dates.ts";
import { groupByDay } from "./group-by-day.ts";
import { INVESTMENT_RANGES, returnsRead } from "./investments.ts";
import { listRows, total } from "./transactions.ts";

const LATEST = 10;

const days = (view: Prepared, rows: Transaction[], all: Transaction[]) => {
  const { snapshot, money } = view;
  const row = listRows(view, new Set(reviewQueue(snapshot).map((i) => i.transaction.id)));
  const shown = dayTotals(snapshot, all, { whole: money.whole });
  const onDay = new Map<string, number>();
  for (const t of all) onDay.set(t.date, (onDay.get(t.date) ?? 0) + 1);
  return groupByDay(rows).map((g) => ({
    key: g.date,
    title: longDay(g.date, view.today),
    total: (onDay.get(g.date) ?? 0) > 1 ? total(view, shown.totals.get(g.date) ?? 0) : null,
    rows: g.items.map((t) => row(t, { shown: shown.rows, partial: shown.partial })),
  }));
};

const history = (snapshot: Snapshot, { money }: Prepared, id: string, feed: Sources) => {
  const changes = feed.changes(id);
  if (!changes) return null;
  const nameOf = nameLookup(snapshot.categories, snapshot.tags, snapshot.accounts);
  return changes.map((batch) => {
    const summary = historySummary(batch, nameOf, money);
    const actor = actorView(batch.actor);
    return {
      id: batch.id,
      date: shortDate(batch.at.slice(0, 10)),
      what: summary.what,
      field: summary.field,
      from: summary.from,
      to: summary.to,
      actor: actor.kind === "rule" ? "Rule" : actor.name,
      undone: batch.undoneBy !== undefined,
      canUndo: batch.undoneBy === undefined && !batch.counts && !batch.relink,
    };
  });
};

export const account: View = (context, params = {}) => {
  const view = prepare(context, params);
  const { snapshot, accounts, money, today } = view;
  const id = text(params, "id") ?? "";
  const lead = accountLead(accounts, id);
  if (lead !== id && accounts.some((a) => a.id === lead && !a.closedOn))
    return { reads: [], account: null, movedTo: lead };
  const replaced = accounts.some((a) => a.partOf === id);
  const found = accounts.find(
    (a) => a.id === id && (!a.closedOn || replaced) && !isImportedTotal(a),
  );
  if (!found) return { reads: [], account: null, movedTo: null };
  const feed = sources(context, params);
  const all = accountTransactions(snapshot, id, {
    accounts,
    rows: params.all ? [...snapshot.transactions, ...(context.older ?? [])] : snapshot.transactions,
  });
  const rows = params.all ? all : all.slice(0, LATEST);
  const holds = found.type === "investment" && !found.closedOn;
  const invested = holds && !found.hidden;
  const range = oneOf(params, "returnsRange", INVESTMENT_RANGES, "1Y");
  const returnReads = () => [
    ...(range === "ALL" ? [netWorthRead(snapshot, today)] : []),
    ...(range !== "ALL" || feed.netWorth ? [returnsRead(today, range, feed)] : []),
  ];
  const changes = `api/changes?limit=50&object=account&id=${encodeURIComponent(id)}`;
  return {
    reads:
      params.demo === true
        ? []
        : [
            ...sharedReads(today),
            read(`changes-${id}`, changes),
            ...(invested ? returnReads() : []),
          ],
    movedTo: null,
    account: {
      ...identity(found, feed),
      closable: closableByHand(accounts, id),
      balanceLabel: found.closedOn ? "Left when closed" : "Balance",
      closed: found.closedOn ? shortDate(found.closedOn) : null,
      balance: balanceText(money, found, money.rowShown(found.balanceCents)),
      type: ACCOUNT_TYPES.find((t) => t.type === found.type)?.label ?? "",
      age: accountAge(found, today, feed),
      ...spark(money, found, today, feed),
      holdingsNote: !holds
        ? null
        : found.holdingsMissed &&
            found.holdingsReadOn &&
            (found.holdingsMissed === "loading" ||
              snapshot.holdings.some((h) => h.accountId === id))
          ? `As of ${shortDate(found.holdingsReadOn)}`
          : found.holdingsMissed === "loading"
            ? "Loading"
            : null,
      holdings: holds
        ? accountHoldings(
            // A hidden account is left out of the shown list, not out of its own page.
            { holdings: snapshot.holdings, accounts: context.snapshot.accounts },
            id,
            { whole: money.whole },
          ).map((h) => {
            const gain = h.gainCents === null ? null : changeOf(h.gainCents, money);
            return {
              ...holdingDetail(money, h),
              symbol: h.symbol ?? "Cash and other",
              shares: h.quantity === null ? null : sharesLabel(h.quantity),
              cost:
                gain && h.costBasisCents !== null
                  ? `Cost ${money.formatDollars(h.costBasisCents)}`
                  : null,
              gainArrow: gain?.arrow ?? null,
              gain: gain ? money.formatDollars(gain.size) : null,
              gainRatio: h.gainRatio ? formatPercent(Math.abs(h.gainRatio)) : null,
              value: h.shownCents === null ? "-" : money.formatBalance(h.shownCents),
              portion: h.sharePercent === null ? "-" : `${h.sharePercent}%`,
            };
          })
        : [],
      returns: invested ? accountReturns(money, found, today, range, feed) : null,
      days: days(view, rows, all),
      accountIds: accountRowIds({ accounts, transactions: snapshot.transactions }, id),
      history: history(context.snapshot, view, id, feed),
      userName: found.userName ?? null,
      maxName: MAX_ACCOUNT_NAME,
    },
  };
};
