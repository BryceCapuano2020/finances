import { addDays, daysBetween } from "../dates.ts";
import type { Cents, InvestmentFlow, IsoDate, PricePoint } from "../domain.ts";
import { upperBound } from "../networth/bisect.ts";
import type { ReturnFlow } from "./arrivals.ts";
import { carriedCloses } from "./carry.ts";
import { chainReturn, type Return } from "./chain.ts";

export interface ValuePoint {
  date: IsoDate;
  valueCents: Cents;
}

export interface Benchmark {
  series: ValuePoint[];
  twr: Return;
}

type CloseOn = (date: IsoDate) => Cents;

const unitsBy = (
  closeOn: CloseOn,
  flows: InvestmentFlow[],
  startValueCents: Cents,
  from: IsoDate,
): ((date: IsoDate) => number) => {
  const bought = flows.filter((f) => f.date > from).sort((a, b) => a.date.localeCompare(b.date));
  let units = 0;
  const running = bought.map((f) => {
    units += f.amountCents / closeOn(f.date);
    return units;
  });
  const start = startValueCents / closeOn(from);
  return (date) => start + (running[upperBound(bought, date, (f) => f.date) - 1] ?? 0);
};

// Money that left with an emptied account takes the same share of the comparison, not the same
// amount, which it may not hold.
const comparisonFlows = (
  closeOn: CloseOn,
  flows: ReturnFlow[],
  startValueCents: Cents,
  from: IsoDate,
): InvestmentFlow[] => {
  let units = startValueCents / closeOn(from);
  return flows.map((f) => {
    if (f.date <= from) return f;
    const close = closeOn(f.date);
    const amountCents =
      f.share === undefined ? f.amountCents : Math.round(-f.share * units * close);
    units += amountCents / close;
    return { ...f, amountCents };
  });
};

export const benchmarkReturn = (
  prices: PricePoint[],
  moved: ReturnFlow[],
  startValueCents: Cents,
  from: IsoDate,
  to: IsoDate,
): Benchmark => {
  const closeOn = carriedCloses(prices);
  const flows = comparisonFlows(closeOn, moved, startValueCents, from);
  const unitsOn = unitsBy(closeOn, flows, startValueCents, from);
  const valueOn = (date: IsoDate): Cents => Math.max(0, Math.round(unitsOn(date) * closeOn(date)));
  const series = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i);
    return { date, valueCents: valueOn(date) };
  });
  return { series, twr: chainReturn(valueOn, flows, from, to) };
};
