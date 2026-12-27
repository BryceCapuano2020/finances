import {
  type Account,
  accountReturnRows,
  addDays,
  formatPercent,
  type InvestmentPerformance,
  type IsoDate,
  missingAmong,
  performanceVisible,
  returnsShown,
  shownRangeEnd,
  shownRangeStart,
  shownReturn,
  staleAccounts,
  type ValuePoint,
  type ViewOptions,
  waitingOnBank,
} from "@finances/core";
import { read, type Sources } from "./account-sources.ts";
import { sinceDate } from "./dates.ts";
import { signedBy } from "./format.ts";

export type { InvestmentPerformance, ValuePoint };
export { performanceVisible };

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}

export type InvestmentRange = "1Y" | "3Y" | "ALL";
export const INVESTMENT_RANGES: InvestmentRange[] = ["1Y", "3Y", "ALL"];

const RANGE_DAYS: Record<InvestmentRange, number> = { "1Y": 365, "3Y": 1095, ALL: 1825 };
const API_LIMIT_DAYS = 1825;

export const investmentFrom = (
  range: InvestmentRange,
  today: IsoDate,
  historyStart?: IsoDate,
): IsoDate => {
  const limit = addDays(today, -API_LIMIT_DAYS);
  if (range !== "ALL" || !historyStart) return addDays(today, -RANGE_DAYS[range]);
  return historyStart > limit ? historyStart : limit;
};

export const investmentsRead = (
  today: IsoDate,
  range: InvestmentRange,
  { netWorth }: Pick<Sources, "netWorth">,
) =>
  read(
    "investments",
    `api/investments/performance?from=${investmentFrom(range, today, netWorth?.[0]?.date)}&to=${today}`,
    `investments-${range}`,
  );

export const returnsRead = (
  today: IsoDate,
  range: InvestmentRange,
  feed: Pick<Sources, "netWorth">,
) => ({ ...investmentsRead(today, range, feed), key: `returns-${range}` });

export const toSeries = (points: ValuePoint[] | undefined): SeriesPoint[] =>
  (points ?? []).map((p) => ({ date: p.date, cents: p.valueCents }));

export const percentLabel = (ratio: number | null | undefined): string =>
  ratio === null || ratio === undefined ? "-" : signedBy(ratio, formatPercent);

export const hasHistory = (points: ValuePoint[] | undefined): boolean =>
  new Set((points ?? []).filter((p) => p.valueCents !== 0).map((p) => p.date)).size >= 2;

export const rangeLabel = (start: IsoDate | null, end: IsoDate | null, today: IsoDate): string =>
  [start ? `from ${sinceDate(start, today)}` : "", end ? `to ${sinceDate(end, today)}` : ""]
    .filter(Boolean)
    .join(" ");

/** What the Wealth section may show of one answer, the same on the web and the iPhone. */
export const sectionFigures = (
  data: InvestmentPerformance | null,
  accounts: Account[],
  today: IsoDate,
  lastCheck: (account: Account) => string,
) => {
  const trusted = returnsShown(data?.availability?.flows ?? false, accounts, today, lastCheck);
  const investments = accounts.filter((a) => a.type === "investment" && !a.hidden);
  const stale = new Set(staleAccounts(investments, today, lastCheck).map((a) => a.id));
  // Rows of current accounts keep their figures beside a stale one, so they keep their date.
  const figured =
    trusted || data?.accounts?.some((a) => !stale.has(a.accountId) && a.marketChangeCents !== null);
  const end = data && figured ? shownRangeEnd(data.asOf, today) : null;
  const onHold = data && !figured ? missingAmong(accounts, stale) : null;
  const late = onHold ?? (data && end ? waitingOnBank(data, accounts, today) : null);
  return {
    history: hasHistory(data?.series),
    trusted,
    stale,
    compared: trusted ? (data?.benchmark ?? null) : null,
    market: trusted ? (data?.marketChangeCents ?? null) : null,
    end: rangeLabel(null, end, today),
    waiting: late
      ? {
          date: end ? `To ${sinceDate(end, today)}` : null,
          accountId: late.id,
          name: late.name,
          more: late.others ? `and ${late.others} more` : null,
          note: "Waiting for the bank",
        }
      : null,
  };
};

/** The By account rows, or none when no account has a figure to compare. */
export const byAccountRows = (
  data: InvestmentPerformance,
  accounts: Account[],
  stale: ReadonlySet<string>,
  today: IsoDate,
  options: ViewOptions,
) => {
  const rows = accountReturnRows(
    data.accounts.map((a) => shownReturn(a, stale)),
    accounts,
    options,
  );
  if (rows.every((r) => r.marketChangeCents === null && r.twr === null)) return [];
  return rows.map((r) => {
    const from = shownRangeStart(r.startDate, data.from);
    return {
      ...r,
      since: from && r.marketChangeCents !== null ? `since ${sinceDate(from, today)}` : null,
      returnLabel: percentLabel(r.twr?.total),
    };
  });
};
