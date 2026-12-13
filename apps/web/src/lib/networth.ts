import { type Account, addDays, type IsoDate, type NetWorthPoint } from "@finances/core";

export type Range = "1M" | "3M" | "6M" | "YTD" | "1Y" | "ALL";
const END_CHAR_PX = 8.6;
const END_TAG_PAD = 12;

export const endTagMargin = (labels: string[], base: number): number =>
  Math.max(
    base,
    END_TAG_PAD + Math.ceil(Math.max(0, ...labels.map((l) => l.length)) * END_CHAR_PX),
  );

export const RANGES: Range[] = ["1M", "3M", "6M", "YTD", "1Y", "ALL"];

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}

const RANGE_DAYS: Partial<Record<Range, number>> = { "1M": 30, "3M": 90, "6M": 182, "1Y": 365 };
const STALE_DAYS = 3;

const rangeStart = (range: Range, today: IsoDate): IsoDate | null => {
  if (range === "ALL") return null;
  if (range === "YTD") return `${today.slice(0, 4)}-01-01`;
  return addDays(today, -(RANGE_DAYS[range] ?? 0));
};

export const rangeSeries = (series: SeriesPoint[], range: Range, today: IsoDate): SeriesPoint[] => {
  const start = rangeStart(range, today);
  return start ? series.filter((p) => p.date >= start) : series;
};

export const periodChange = (series: SeriesPoint[]): number => {
  const first = series[0];
  const last = series.at(-1);
  return first && last && series.length > 1 ? last.cents - first.cents : 0;
};

export const isStale = (account: Account, today: IsoDate): boolean =>
  !account.closedOn && account.updatedAt.slice(0, 10) < addDays(today, -STALE_DAYS);

export const staleAccounts = (accounts: Account[], today: IsoDate): Account[] =>
  accounts.filter((a) => isStale(a, today));

export const netWorth = (accounts: Account[]): number =>
  accounts.reduce((sum, a) => sum + a.balanceCents, 0);

const alignEnd = (series: SeriesPoint[], endCents: number): SeriesPoint[] => {
  const last = series.at(-1);
  if (!last) return series;
  const shift = endCents - last.cents;
  return shift === 0 ? series : series.map((p) => ({ ...p, cents: p.cents + shift }));
};

export const netWorthSeries = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
): SeriesPoint[] => {
  const open = netWorth(accounts.filter((a) => !a.closedOn));
  return alignEnd(
    points.length > 0
      ? points.map((p) => ({ date: p.date, cents: p.assetsCents + p.liabilitiesCents }))
      : [{ date: today, cents: open }],
    open,
  );
};

export const lastDays = (series: SeriesPoint[], today: IsoDate, days: number): SeriesPoint[] =>
  series.filter((p) => p.date >= addDays(today, -days));

export const changeOver = (series: SeriesPoint[], today: IsoDate, days: number): number => {
  const window = lastDays(series, today, days);
  const first = window[0];
  const last = window.at(-1);
  return first && last ? last.cents - first.cents : 0;
};

export const currentNetWorth = (
  points: NetWorthPoint[],
  accounts: Account[],
  today: IsoDate,
): number => netWorthSeries(points, accounts, today).at(-1)?.cents ?? 0;
