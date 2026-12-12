import { addDays, daysBetween } from "../dates.ts";
import type { Cents, InvestmentFlow, IsoDate, PricePoint } from "../domain.ts";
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

export const benchmarkReturn = (
  prices: PricePoint[],
  flows: InvestmentFlow[],
  startValueCents: Cents,
  from: IsoDate,
  to: IsoDate,
): Benchmark => {
  const valueOn = (date: IsoDate): Cents =>
    Math.round(unitsOn(prices, flows, startValueCents, from, date) * carriedClose(prices, date));
  const series = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => {
    const date = addDays(from, i);
    return { date, valueCents: valueOn(date) };
  });
  return { series, twr: chainReturn(valueOn, flows, from, to) };
};
