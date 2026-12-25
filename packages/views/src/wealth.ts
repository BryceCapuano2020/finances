import {
  type Account,
  type AccountType,
  accountCheckAt,
  groupAccounts,
  isBackfillBlocked,
  isDebt,
  isImportedTotal,
  MAX_ACCOUNT_NAME,
  type NetWorthRange,
  needsSignIn,
  netWorthView,
  staleAccounts,
  totalShownCents,
} from "@finances/core";
import { accountAge, balanceText, identity, spark } from "./account-row.ts";
import { backfillOf, read, type Sources, sharedReads, sources } from "./account-sources.ts";
import { ACCOUNT_TYPES } from "./account-types.ts";
import { type Params, type Prepared, prepare, text, type View } from "./context.ts";
import { sinceDate } from "./dates.ts";
import { INVESTMENT_RANGES, type InvestmentRange, investmentFrom } from "./investments.ts";
import { investmentsSection } from "./investments-section.ts";
import { wealthChart } from "./wealth-chart.ts";
import { NET_WORTH_RANGES } from "./wealth-ranges.ts";

const netWorth = (
  { money, snapshot, today }: Prepared,
  feed: Sources,
  range: NetWorthRange,
  lastCheck: (account: Account) => string,
) => {
  const view = netWorthView(feed.netWorth ?? [], snapshot.accounts, today, range, {
    lastCheck,
  });
  const change = view.changeCents;
  const since = `since ${sinceDate(view.startDate, today)}`;
  const size = money.formatDollars(Math.abs(change));
  const known = feed.netWorth !== null && !view.empty;
  return {
    value: money.formatBalance(view.currentCents),
    change: known
      ? {
          text: `${change >= 0 ? "↑" : "↓"}${size}`,
          tone: change >= 0 ? ("in" as const) : null,
          label: `${change >= 0 ? "Up" : "Down"} ${size} ${since}`,
        }
      : null,
    since: known ? since : null,
    leftOut: view.leftOut,
    empty: feed.netWorth !== null && view.empty,
  };
};

const stale = ({ snapshot, today }: Prepared, { banks }: Sources) => {
  const found = staleAccounts(
    snapshot.accounts,
    today,
    (a) => accountCheckAt(a, banks),
    (a) => needsSignIn(a, banks),
  );
  if (found.length === 0) return null;
  return {
    label: `${found.length} ${found.length === 1 ? "account" : "accounts"} stale`,
    names: found.map((a) => a.name).join(", "),
  };
};

const groups = (
  { money, today }: Prepared,
  feed: Sources,
  real: Account[],
  showHidden: boolean,
) => {
  const total = (type: AccountType, counted: Account[]) => {
    if (counted.length === 0) return null;
    if (counted.every((a) => a.balanceMissing === "never")) return "-";
    const cents = totalShownCents(
      counted.map((a) => a.balanceCents),
      money.whole,
    );
    return (isDebt({ type }) ? money.formatCents : money.formatBalance)(cents);
  };
  return ACCOUNT_TYPES.flatMap(({ type, label }) => {
    const ofType = real.filter((a) => a.type === type);
    const grouped = groupAccounts(showHidden ? ofType : ofType.filter((a) => !a.hidden));
    const list = [...grouped.assets, ...grouped.debts];
    if (list.length === 0) return [];
    return [
      {
        key: type,
        title: label,
        rows: list.map((a) => ({
          ...identity(a, feed),
          age: accountAge(a, today, feed),
          ...spark(money, a, today, feed),
          balance: balanceText(
            money,
            a,
            a.hidden ? a.balanceCents : money.rowShown(a.balanceCents),
          ),
          hidden: a.hidden === true,
          notListed: Boolean(a.bankLastReportedOn),
        })),
        total: total(
          type,
          list.filter((a) => !a.hidden),
        ),
      },
    ];
  });
};

const NET_WORTH_FROM = "2000-01-01";

const reads = ({ snapshot, today }: Prepared, feed: Sources, range: InvestmentRange) => {
  const from = investmentFrom(range, today, feed.netWorth?.[0]?.date);
  const backfill = backfillOf(snapshot) ? 1 : 0;
  return [
    read(
      "netWorth",
      `api/net-worth?from=${NET_WORTH_FROM}&to=${today}&backfill=${backfill}&accounts=1`,
    ),
    ...sharedReads(today),
    read(
      "investments",
      `api/investments/performance?from=${from}&to=${today}`,
      `investments-${range}`,
    ),
  ];
};

const oneOf = <T extends string>(params: Params, key: string, known: T[], fallback: T): T =>
  known.find((k) => k === text(params, key)) ?? fallback;

export const wealth: View = (context, params = {}) => {
  const view = prepare(context, params);
  const { money, snapshot, today } = view;
  const feed = sources(context, params);
  const range = oneOf(params, "range", NET_WORTH_RANGES, "1Y");
  const lastCheck = (a: Account) => accountCheckAt(a, feed.banks);
  const real = view.accounts.filter((a) => !isImportedTotal(a) && !a.closedOn);
  const hiddenCount = real.filter((a) => a.hidden).length;
  const showHidden = hiddenCount > 0 && params.showHidden === true;
  const figure = netWorth(view, feed, range, lastCheck);
  const drawn =
    feed.netWorth && !figure.empty
      ? wealthChart(money, feed.netWorth, snapshot.accounts, today, range)
      : null;
  const investmentRange = oneOf(params, "investmentRange", INVESTMENT_RANGES, "1Y");
  return {
    reads: params.demo === true ? [] : reads(view, feed, investmentRange),
    netWorth: figure,
    ranges: NET_WORTH_RANGES.map((value) => ({ value, selected: value === range })),
    backfill: isBackfillBlocked(snapshot.accounts) ? null : { on: backfillOf(snapshot) },
    chart: drawn?.chart ?? null,
    table: drawn?.table ?? null,
    stale: stale(view, feed),
    investments: investmentsSection(
      money,
      snapshot.accounts,
      today,
      investmentRange,
      feed,
      lastCheck,
    ),
    hidden: hiddenCount > 0 ? { count: hiddenCount, shown: showHidden } : null,
    groups: groups(view, feed, real, showHidden),
    maxName: MAX_ACCOUNT_NAME,
  };
};
