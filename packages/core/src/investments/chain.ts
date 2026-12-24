import { daysBetween } from "../dates.ts";
import type { Cents, InvestmentFlow, IsoDate } from "../domain.ts";
import { upperBound } from "../networth/bisect.ts";

const DAYS_PER_YEAR = 365;

export interface Return {
  total: number;
  annualized: number | null;
}

/** The first day a value includes the flow. */
export type SeenOn = (flow: InvestmentFlow) => IsoDate | undefined;

const ownDate: SeenOn = (flow) => flow.date;

const boundaries = (flows: InvestmentFlow[], from: IsoDate, to: IsoDate): IsoDate[] => {
  const inside = flows.map((f) => f.date).filter((d) => d > from && d < to);
  return [...new Set([from, ...inside.sort(), to])];
};

// What was first seen after one point and by the next, for each point.
const flowsByPoint = (points: IsoDate[], flows: InvestmentFlow[], seenOn: SeenOn): Cents[] => {
  const during = points.map(() => 0);
  for (const flow of flows) {
    const day = seenOn(flow);
    if (day === undefined) continue;
    const after = upperBound(points, day, (p) => p);
    const i = points[after - 1] === day ? after - 1 : after;
    const start = points[i - 1];
    const end = points[i];
    if (start !== undefined && end !== undefined && start < day && day <= end)
      during[i] = (during[i] ?? 0) + flow.amountCents;
  }
  return during;
};

export const chainReturn = (
  valueOn: (date: IsoDate) => Cents,
  flows: InvestmentFlow[],
  from: IsoDate,
  to: IsoDate,
  seenOn: SeenOn = ownDate,
): Return => {
  const points = boundaries(flows, from, to);
  const during = flowsByPoint(points, flows, seenOn);
  let growth = 1;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1] ?? from;
    const end = points[i] ?? to;
    const startValue = valueOn(start);
    if (startValue <= 0) continue;
    growth *= (valueOn(end) - (during[i] ?? 0)) / startValue;
  }
  const total = growth - 1;
  const days = daysBetween(from, to);
  const annualized = days > DAYS_PER_YEAR ? growth ** (DAYS_PER_YEAR / days) - 1 : null;
  return { total, annualized };
};
