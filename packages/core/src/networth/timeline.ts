import { isImportedTotal } from "../accounts/imported.ts";
import { valueAxis } from "../chart.ts";
import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { Account, Cents, IsoDate, NetWorthBandPoint } from "../domain.ts";
import { formatBalanceAxis } from "../money.ts";
import { isDebt } from "./groups.ts";
import { type NetWorthRange, rangeStart } from "./view.ts";

const AXIS_TICKS = 8;

export type WealthBand = "cash" | "investments" | "other" | "debt";

const BAND_ORDER: WealthBand[] = ["cash", "investments", "other", "debt"];

const BY_TYPE: Partial<Record<Account["type"], WealthBand>> = {
  cash: "cash",
  investment: "investments",
};

export const wealthBand = (account: Account | undefined, cents: Cents): WealthBand => {
  if (!account) return cents < 0 ? "debt" : "other";
  if (isDebt(account)) return "debt";
  return BY_TYPE[account.type] ?? "other";
};

const openByBand = (accounts: Account[]): Record<WealthBand, Cents> => {
  const totals = { cash: 0, investments: 0, other: 0, debt: 0 };
  for (const a of accounts)
    if (!a.closedOn && !a.hidden) totals[wealthBand(a, a.balanceCents)] += a.balanceCents;
  return totals;
};

export const alignBands = (
  points: NetWorthBandPoint[],
  accounts: Account[],
): NetWorthBandPoint[] => {
  const last = points.at(-1);
  if (!last) return points;
  const open = openByBand(accounts);
  const cash = open.cash - last.cashCents;
  const investments = open.investments - last.investmentsCents;
  const other = open.other - last.otherCents;
  const debt = open.debt - last.liabilitiesCents;
  return points.map((p) => ({
    date: p.date,
    cashCents: p.cashCents + cash,
    investmentsCents: p.investmentsCents + investments,
    otherCents: p.otherCents + other,
    assetsCents: p.assetsCents + cash + investments + other,
    liabilitiesCents: p.liabilitiesCents + debt,
  }));
};

// Imported totals close on the day per-account balances begin, so earlier days have no split.
export const splitStart = (accounts: Account[]): IsoDate =>
  accounts
    .filter((a) => isImportedTotal(a) && !a.hidden)
    .map((a) => a.closedOn ?? "")
    .sort()
    .at(-1) ?? "";

export interface WealthDay {
  date: IsoDate;
  cashCents: Cents;
  investmentsCents: Cents;
  otherCents: Cents;
  debtCents: Cents;
  netWorthCents: Cents;
  /** False before per-account history starts: only `netWorthCents` is known. */
  split: boolean;
}

export interface WealthTick {
  cents: Cents;
  position: number;
  label: string;
}

export interface WealthAxis {
  lo: Cents;
  hi: Cents;
  ticks: WealthTick[];
  position: (cents: Cents) => number;
}

export interface WealthTimeline {
  days: WealthDay[];
  /** Index of the first day with a split, or null when no visible day has one. */
  splitFrom: number | null;
  /** Categories with a balance on a split day in the visible range, in drawing order. */
  bands: WealthBand[];
  axis: WealthAxis;
}

export const wealthAxis = (minCents: Cents, maxCents: Cents): WealthAxis => {
  const axis = valueAxis([minCents, maxCents], { zero: true, count: AXIS_TICKS });
  return {
    lo: axis.lo,
    hi: axis.hi,
    // An axis under a dollar tall would print $0 on every line, so each label is drawn once.
    ticks: axis.ticks
      .map((cents) => ({ cents, position: axis.position(cents), label: formatBalanceAxis(cents) }))
      .filter((tick, i, all) => tick.label !== all[i - 1]?.label),
    position: axis.position,
  };
};

const toDay = (p: NetWorthBandPoint, date: IsoDate, split: boolean): WealthDay => {
  if (!split)
    return {
      date,
      cashCents: 0,
      investmentsCents: 0,
      otherCents: 0,
      debtCents: 0,
      netWorthCents: p.assetsCents + p.liabilitiesCents,
      split: false,
    };
  let cash = p.cashCents;
  let investments = p.investmentsCents;
  let other = p.otherCents;
  let debt = p.liabilitiesCents;
  if (debt > 0) {
    cash += debt;
    debt = 0;
  }
  let shortfall = 0;
  if (cash < 0) [cash, shortfall] = [0, shortfall - cash];
  if (investments < 0) [investments, shortfall] = [0, shortfall - investments];
  if (other < 0) [other, shortfall] = [0, shortfall - other];
  return {
    date,
    cashCents: cash,
    investmentsCents: investments,
    otherCents: other,
    debtCents: debt - shortfall,
    netWorthCents: p.assetsCents + p.liabilitiesCents,
    split: true,
  };
};

export const openBandPoint = (accounts: Account[], today: IsoDate): NetWorthBandPoint => {
  const open = openByBand(accounts);
  return {
    date: today,
    cashCents: open.cash,
    investmentsCents: open.investments,
    otherCents: open.other,
    assetsCents: open.cash + open.investments + open.other,
    liabilitiesCents: open.debt,
  };
};

const filled = (
  points: NetWorthBandPoint[],
  from: IsoDate,
  to: IsoDate,
  splitFrom: IsoDate,
): WealthDay[] => {
  const days: WealthDay[] = [];
  let at = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    while (at + 1 < points.length && (points[at + 1]?.date ?? "") <= date) at++;
    const source = points[at];
    if (source) days.push(toDay(source, date, source.date >= splitFrom));
  }
  return days;
};

export const wealthTimeline = (
  points: NetWorthBandPoint[],
  accounts: Account[],
  today: IsoDate,
  range: NetWorthRange,
): WealthTimeline => {
  const aligned = alignBands(points, accounts);
  const source = aligned.length > 0 ? aligned : [openBandPoint(accounts, today)];
  const first = source[0]?.date ?? today;
  const start = rangeStart(range, today);
  const from = start && start > first ? start : first;
  const end = (source.at(-1)?.date ?? today) > today ? (source.at(-1)?.date ?? today) : today;
  const days = filled(source, from, end, splitStart(accounts));
  const stacked = days.map((d) => d.cashCents + d.investmentsCents + d.otherCents);
  const bottoms = days.map((d) => d.debtCents);
  const nets = days.map((d) => d.netWorthCents);
  const splitFrom = days.findIndex((d) => d.split);
  const used = (has: (d: WealthDay) => boolean) => days.some((d) => d.split && has(d));
  const present: Record<WealthBand, boolean> = {
    cash: used((d) => d.cashCents !== 0),
    investments: used((d) => d.investmentsCents !== 0),
    other: used((d) => d.otherCents !== 0),
    debt: used((d) => d.debtCents !== 0),
  };
  return {
    days,
    splitFrom: splitFrom < 0 ? null : splitFrom,
    bands: BAND_ORDER.filter((k) => present[k]),
    axis: wealthAxis(Math.min(0, ...bottoms, ...nets), Math.max(1, ...stacked, ...nets)),
  };
};

export const wealthTableRows = (days: WealthDay[], range: NetWorthRange): WealthDay[] => {
  const last = days.at(-1);
  const kept =
    range === "1M" ? days : days.filter((d) => d === last || d.date === monthEnd(monthOf(d.date)));
  return kept.toReversed();
};

export interface WealthLayer {
  from: number;
  to: number;
}

export interface WealthLayers {
  date: IsoDate;
  cash: WealthLayer;
  investments: WealthLayer;
  other: WealthLayer;
  debt: WealthLayer;
  net: number;
}

export const wealthLayers = (days: WealthDay[], axis: WealthAxis): WealthLayers[] =>
  days.map((d) => {
    const zero = axis.position(0);
    const cash = axis.position(d.cashCents);
    const investments = axis.position(d.cashCents + d.investmentsCents);
    const other = axis.position(d.cashCents + d.investmentsCents + d.otherCents);
    return {
      date: d.date,
      cash: { from: zero, to: cash },
      investments: { from: cash, to: investments },
      other: { from: investments, to: other },
      debt: { from: zero, to: axis.position(d.debtCents) },
      net: axis.position(d.netWorthCents),
    };
  });

export interface WealthRow {
  key: WealthBand | "net";
  name: string;
  /** Null where the day has no split: the cell stays empty, never $0. */
  cents: Cents | null;
}

const BAND_NAMES: Record<WealthBand, string> = {
  cash: "Cash",
  investments: "Investments",
  other: "Other",
  debt: "Debt",
};

const bandCents = (day: WealthDay): Record<WealthBand, Cents> => ({
  cash: day.cashCents,
  investments: day.investmentsCents,
  other: day.otherCents,
  debt: day.debtCents,
});

export const wealthRows = (day: WealthDay, drawn: { bands: WealthBand[] }): WealthRow[] => [
  ...drawn.bands.map((key) => ({
    key,
    name: BAND_NAMES[key],
    cents: day.split ? bandCents(day)[key] : null,
  })),
  { key: "net" as const, name: "Net worth", cents: day.netWorthCents },
];
