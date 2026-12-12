import { daysBetween } from "../dates.ts";
import type { Cents, InvestmentFlow, IsoDate } from "../domain.ts";

const DAYS_PER_YEAR = 365;

export interface Return {
  total: number;
  annualized: number | null;
}

export type FlowSeen = (flow: InvestmentFlow, date: IsoDate) => boolean;

const always: FlowSeen = (flow, date) => flow.date <= date;

const boundaries = (flows: InvestmentFlow[], from: IsoDate, to: IsoDate): IsoDate[] => {
  const inside = flows.map((f) => f.date).filter((d) => d > from && d < to);
  return [...new Set([from, ...inside.sort(), to])];
};

export const chainReturn = (
  valueOn: (date: IsoDate) => Cents,
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
  seen: FlowSeen = always,
): Return => {
  const points = boundaries(flows, from, to);
  let growth = 1;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1] ?? from;
    const end = points[i] ?? to;
    const startValue = valueOn(start);
    if (startValue <= 0) continue;
    const during = flows
      .filter((f) => seen(f, end) && !seen(f, start))
      .reduce((total, f) => total + f.amountCents, 0);
    growth *= (valueOn(end) - during) / startValue;
  }
  const total = growth - 1;
  const days = daysBetween(from, to);
  const annualized = days > DAYS_PER_YEAR ? growth ** (DAYS_PER_YEAR / days) - 1 : null;
  return { total, annualized };
};
