import { countedSpending, type IsoDate, type IsoMonth, monthOf, parentId } from "@finances/core";
import { rowShown, totalShown } from "./format.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

type Counted = ReturnType<typeof countedSpending>;

const countedByMonth = new WeakMap<Snapshot, Map<IsoMonth, Counted>>();

const countedIn = (snapshot: Snapshot, month: IsoMonth): Counted => {
  const months = countedByMonth.get(snapshot) ?? new Map<IsoMonth, Counted>();
  countedByMonth.set(snapshot, months);
  const known = months.get(month);
  if (known) return known;
  const counted = countedSpending(coreSnapshot(snapshot), month, true);
  months.set(month, counted);
  return counted;
};

export const countedAmounts = (
  snapshot: Snapshot,
  months: Iterable<IsoMonth>,
): Map<string, number> => {
  const amounts = new Map<string, number>();
  for (const month of new Set(months)) {
    for (const t of countedIn(snapshot, month)) {
      const id = parentId(t.id);
      amounts.set(id, (amounts.get(id) ?? 0) + t.amountCents);
      if (t.id !== id) amounts.set(t.id, t.amountCents);
    }
  }
  return amounts;
};

export const spentOf = (rows: Transaction[], amounts?: Map<string, number>): number =>
  rows.reduce((total, t) => total - (amounts?.get(t.id) ?? t.amountCents), 0);

export const daySpent = (snapshot: Snapshot, rows: Transaction[]): Map<IsoDate, number> => {
  const amounts = countedAmounts(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const spent = new Map<IsoDate, number>();
  for (const t of rows) {
    const cents = amounts.get(t.id);
    if (cents !== undefined) spent.set(t.date, (spent.get(t.date) ?? 0) - cents);
  }
  return spent;
};

export interface DayShown {
  totals: Map<IsoDate, number>;
  rows: Map<string, number>;
  partial: Set<string>;
}

const pushTo = <K, V>(map: Map<K, V[]>, key: K, value: V) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

export const dayShown = (snapshot: Snapshot, rows: Transaction[]): DayShown => {
  const amounts = countedAmounts(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const shown: DayShown = { totals: new Map(), rows: new Map(), partial: new Set() };
  const days = new Map<IsoDate, Transaction[]>();
  for (const t of rows) if (amounts.has(t.id)) pushTo(days, t.date, t);
  for (const [date, counted] of days) {
    const spent = counted.map((t) => -(amounts.get(t.id) ?? 0));
    for (const t of counted) {
      shown.rows.set(t.id, rowShown(amounts.get(t.id) ?? 0));
      if (amounts.get(t.id) !== t.amountCents) shown.partial.add(t.id);
    }
    shown.totals.set(date, totalShown(spent));
  }
  return shown;
};

export const countedRows = (snapshot: Snapshot, month: IsoMonth): Transaction[] => {
  const ids = new Set(
    countedSpending(coreSnapshot(snapshot), month, true).map((t) => parentId(t.id)),
  );
  return snapshot.transactions.filter((t) => ids.has(t.id));
};

export const breakdownHref = (month: IsoMonth, categoryId: string): string =>
  `#/spending/transactions?${new URLSearchParams({ cat: categoryId, counted: month })}`;
