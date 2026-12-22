import { valueAxis } from "../chart.ts";
import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { Account, Cents, IsoDate, NetWorthBandPoint } from "../domain.ts";
import { formatBalanceAxis } from "../money.ts";
import { isDebt } from "./groups.ts";
import { type NetWorthRange, rangeStart } from "./view.ts";

const AXIS_TICKS = 8;

export type WealthBand = "cash" | "investments" | "other" | "debt";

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

export interface WealthDay {
  date: IsoDate;
  cashCents: Cents;
  investmentsCents: Cents;
  otherCents: Cents;
  debtCents: Cents;
  netWorthCents: Cents;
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
  hasOther: boolean;
  hasDebt: boolean;
  axis: WealthAxis;
}

export const wealthAxis = (minCents: Cents, maxCents: Cents): WealthAxis => {
  const axis = valueAxis([minCents, maxCents], { zero: true, count: AXIS_TICKS });
  return {
    lo: axis.lo,
    hi: axis.hi,
    ticks: axis.ticks.map((cents) => ({
      cents,
      position: axis.position(cents),
      label: formatBalanceAxis(cents),
    })),
    position: axis.position,
  };
};

const toDay = (p: NetWorthBandPoint, date: IsoDate): WealthDay => {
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

const filled = (points: NetWorthBandPoint[], from: IsoDate, to: IsoDate): WealthDay[] => {
  const days: WealthDay[] = [];
  let at = 0;
  for (let date = from; date <= to; date = addDays(date, 1)) {
    while (at + 1 < points.length && (points[at + 1]?.date ?? "") <= date) at++;
    const source = points[at];
    if (source) days.push(toDay(source, date));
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
  const days = filled(source, from, end);
  const stacked = days.map((d) => d.cashCents + d.investmentsCents + d.otherCents);
  const bottoms = days.map((d) => d.debtCents);
  const nets = days.map((d) => d.netWorthCents);
  return {
    days,
    hasOther: days.some((d) => d.otherCents !== 0),
    hasDebt: days.some((d) => d.debtCents !== 0),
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
  cents: Cents;
}

export const wealthRows = (
  day: WealthDay,
  drawn: { hasOther: boolean; hasDebt: boolean },
): WealthRow[] => [
  { key: "cash", name: "Cash", cents: day.cashCents },
  { key: "investments", name: "Investments", cents: day.investmentsCents },
  ...(drawn.hasOther ? [{ key: "other" as const, name: "Other", cents: day.otherCents }] : []),
  ...(drawn.hasDebt ? [{ key: "debt" as const, name: "Debt", cents: day.debtCents }] : []),
  { key: "net", name: "Net worth", cents: day.netWorthCents },
];
