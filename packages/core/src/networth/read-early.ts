import type { Cents, IsoDate, OwnTransfer, Transaction } from "../domain.ts";

export interface Reading {
  date: IsoDate;
  cents: Cents;
}

export interface Rows {
  all: Reading[];
  transfers: Reading[];
}

const grouped = (rows: (Reading & { accountId: string })[]): Map<string, Reading[]> => {
  const groups = new Map<string, Reading[]>();
  for (const { accountId, date, cents } of rows) {
    const group = groups.get(accountId);
    if (group) group.push({ date, cents });
    else groups.set(accountId, [{ date, cents }]);
  }
  return groups;
};

export const rowsByAccount = (
  transactions: Transaction[],
  transfers: OwnTransfer[],
): ((accountId: string) => Rows) => {
  const posted = transactions.filter((t) => !t.pending);
  const all = grouped(posted.map((t) => ({ ...t, cents: t.amountCents })));
  const legs = grouped(transfers.flatMap((t) => [t.out, t.into]));
  return (accountId) => ({ all: all.get(accountId) ?? [], transfers: legs.get(accountId) ?? [] });
};

const total = (rows: Reading[], after: IsoDate, to: IsoDate): Cents =>
  rows.reduce((sum, row) => (row.date > after && row.date <= to ? sum + row.cents : sum), 0);

export const readEarly = (
  { all, transfers }: Rows,
  prior: Reading | undefined,
  at: Reading,
  next: Reading | undefined,
): boolean => {
  const moving = transfers.reduce((sum, row) => (row.date === at.date ? sum + row.cents : sum), 0);
  if (moving === 0 || !(prior || next)) return false;
  if (prior) {
    const expected = total(all, prior.date, at.date);
    if (expected === 0 || at.cents - prior.cents !== expected - moving) return false;
  }
  return !next || next.cents - at.cents === total(all, at.date, next.date) + moving;
};
