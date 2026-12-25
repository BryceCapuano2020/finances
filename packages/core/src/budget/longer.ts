import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { type CompareTo, NORMAL_MONTHS } from "../period/compare.ts";
import { type Period, periodOf } from "../period/period.ts";
import { daysOf } from "../period/spend.ts";
import { CATEGORY_MONTHS } from "./category-view.ts";
import { spendLookupByCategory } from "./compare-pace.ts";
import { firstLoadedMonth, olderStart, olderTotalsIn } from "./older-range.ts";
import { completeMonthsBefore, UNCATEGORIZED } from "./spend.ts";
import { median } from "./stats.ts";

const LONGER_MONTHS = 23;

export const MAX_SNAPSHOT_DAYS = 731;

export const longerStart = (today: IsoDate): IsoDate =>
  `${addMonths(monthOf(today), -LONGER_MONTHS)}-01`;

export const lacksRowsSince = (snapshot: Snapshot, since: IsoDate): boolean =>
  !!olderStart(snapshot) && since < (snapshot.older?.before ?? "");

export const usualLacksRows = (snapshot: Snapshot, { kind, start }: Period): boolean =>
  kind === "month" && lacksRowsSince(snapshot, `${addMonths(monthOf(start), -NORMAL_MONTHS)}-01`);

const olderLastYear = (snapshot: Snapshot, { kind, start }: Period): boolean => {
  const month = addMonths(monthOf(start), -12);
  return (
    kind !== "year" &&
    lacksRowsSince(snapshot, `${month}-01`) &&
    (firstLoadedMonth(snapshot) ?? "") <= month
  );
};

export const lacksCompared = (snapshot: Snapshot, period: Period, wanted?: CompareTo): boolean =>
  usualLacksRows(snapshot, period) || (wanted === "lastYear" && olderLastYear(snapshot, period));

export const merchantsLackRows = (snapshot: Snapshot, month: IsoMonth): boolean =>
  lacksRowsSince(snapshot, `${addMonths(month, 1 - CATEGORY_MONTHS)}-01`);

const MONTHS_BACK: Record<CompareTo, number> = { usual: 0, previous: 1, lastYear: 12 };

const spentByCategory = (snapshot: Snapshot, month: IsoMonth): Map<string, Cents> => {
  const spent = new Map<string, Cents>();
  const add = (id: string, cents: Cents) => spent.set(id, (spent.get(id) ?? 0) + cents);
  const days = daysOf(periodOf("month", `${month}-01`));
  for (const [id, on] of spendLookupByCategory(snapshot, [month]))
    for (const day of days) add(id, on(day));
  const known = new Set(snapshot.categories.map((c) => c.id));
  for (const t of olderTotalsIn(snapshot, `${month}-01`, monthEnd(month)))
    add(known.has(t.categoryId ?? "") ? (t.categoryId ?? "") : UNCATEGORIZED, t.cents);
  return spent;
};

export const referenceReserveCents = (
  snapshot: Snapshot,
  { start }: Period,
  to: CompareTo,
): Cents => {
  const first = firstLoadedMonth(snapshot);
  const month = monthOf(start);
  const one = addMonths(month, -MONTHS_BACK[to]);
  const months =
    to !== "usual" && first && one >= first
      ? [one]
      : completeMonthsBefore(snapshot, month, NORMAL_MONTHS, first);
  const spent = months.map((m) => spentByCategory(snapshot, m));
  const ids = new Set(spent.flatMap((by) => [...by.keys()]));
  return [...ids].reduce((total, id) => total + median(spent.map((by) => by.get(id) ?? 0)), 0);
};
