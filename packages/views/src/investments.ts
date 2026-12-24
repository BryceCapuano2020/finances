import { addDays, daysBetween, formatPercent, type IsoDate } from "@finances/core";
import { signedBy } from "./format.ts";

export interface SeriesPoint {
  date: IsoDate;
  cents: number;
}

export type InvestmentRange = "1Y" | "3Y" | "ALL";
export const INVESTMENT_RANGES: InvestmentRange[] = ["1Y", "3Y", "ALL"];

const RANGE_DAYS: Record<InvestmentRange, number> = { "1Y": 365, "3Y": 1095, ALL: 1825 };
const API_LIMIT_DAYS = 1825;

export interface ValuePoint {
  date: IsoDate;
  valueCents: number;
}

interface Return {
  total: number;
  annualized: number | null;
}

interface Availability {
  balances: boolean;
  flows: boolean;
  prices: boolean;
}

export interface InvestmentPerformance {
  from: IsoDate;
  to: IsoDate;
  series: ValuePoint[];
  portfolioValueCents: number;
  twr: Return | null;
  benchmark: { symbol: string; series: ValuePoint[]; twr: Return } | null;
  contributions: { inCents: number; outCents: number; netCents: number } | null;
  availability: Availability;
}

export const investmentFrom = (
  range: InvestmentRange,
  today: IsoDate,
  historyStart?: IsoDate,
): IsoDate => {
  const limit = addDays(today, -API_LIMIT_DAYS);
  if (range !== "ALL" || !historyStart) return addDays(today, -RANGE_DAYS[range]);
  return historyStart > limit ? historyStart : limit;
};

export const toSeries = (points: ValuePoint[] | undefined): SeriesPoint[] =>
  (points ?? []).map((p) => ({ date: p.date, cents: p.valueCents }));

export const percentLabel = (ratio: number | null | undefined): string =>
  ratio === null || ratio === undefined ? "-" : signedBy(ratio, formatPercent);

export const hasHistory = (points: ValuePoint[] | undefined): boolean =>
  new Set((points ?? []).filter((p) => p.valueCents !== 0).map((p) => p.date)).size >= 2;

const MIN_RETURN_DAYS = 30;

const returnMeasurable = (points: ValuePoint[] | undefined): boolean => {
  const valued = (points ?? []).filter((p) => p.valueCents > 0);
  const first = valued[0];
  const last = points?.[points.length - 1];
  return !!first && !!last && daysBetween(first.date, last.date) >= MIN_RETURN_DAYS;
};

export const performanceVisible = (
  portfolioValueCents: number,
  points: ValuePoint[] | undefined,
): boolean => portfolioValueCents > 0 && returnMeasurable(points);
