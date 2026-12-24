import { addDays, daysBetween } from "../dates.ts";
import type { Cents, InvestmentFlow, IsoDate, PricePoint } from "../domain.ts";
import type { ReturnFlow } from "./arrivals.ts";
import { carriedClose } from "./carry.ts";
import { chainReturn, type Return } from "./chain.ts";

export interface ValuePoint {
  date: IsoDate;
  valueCents: Cents;
}

export interface Benchmark {
  series: ValuePoint[];
  twr: Return;
}

const unitsOn = (
  prices: PricePoint[],
  flows: InvestmentFlow[],
  startValueCents: Cents,
  from: IsoDate,
  date: IsoDate,
): number => {
  const bought = flows
    .filter((f) => f.date > from && f.date <= date)
    .reduce((units, f) => units + f.amountCents / carriedClose(prices, f.date), 0);
  return startValueCents / carriedClose(prices, from) + bought;
};

// Money that left with an emptied account takes the same share of the comparison, not the same
// amount, which it may not hold.
const comparisonFlows = (
  prices: PricePoint[],
  flows: ReturnFlow[],
  startValueCents: Cents,
  from: IsoDate,
): InvestmentFlow[] => {
  let units = startValueCents / carriedClose(prices, from);
  return flows.map((f) => {
    if (f.date <= from) return f;
    const close = carriedClose(prices, f.date);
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
  const flows = comparisonFlows(prices, moved, startValueCents, from);
  const valueOn = (date: IsoDate): Cents =>
    Math.max(
      0,
      Math.round(unitsOn(prices, flows, startValueCents, from, date) * carriedClose(prices, date)),
    );
  const series = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i);
    return { date, valueCents: valueOn(date) };
  });
  return { series, twr: chainReturn(valueOn, flows, from, to) };
};
