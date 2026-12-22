import type { Cents, IsoDate } from "../domain.ts";

export interface Reading {
  date: IsoDate;
  cents: Cents;
}

export const readEarly = (rows: Reading[], earlier: Reading, later: Reading): boolean => {
  const moved = (has: (date: IsoDate) => boolean) =>
    rows.filter((row) => has(row.date)).reduce((sum, row) => sum + row.cents, 0);
  const cents = later.cents - earlier.cents;
  return (
    cents === moved((date) => date >= earlier.date && date < later.date) &&
    cents !== moved((date) => date > earlier.date && date <= later.date)
  );
};
