import {
  addDays,
  type CalendarBill,
  type CalendarDayView,
  calendarView,
  type IsoDate,
  monthOf,
  type Period,
  periodContains,
  type Snapshot,
  spendingRowsIn,
  splitTransfers,
} from "@finances/core";
import { longDay, mondayRow } from "../dates.ts";
import type { MoneyFormat } from "../format.ts";
import { groupByDay, otherInRange } from "../group-by-day.ts";
import { budgetMonth } from "../period.ts";
import type { DayData } from "./day.ts";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MAX_BILL_ICONS = 2;
const WEEK = 7;

export const datesOf = (period: Period): IsoDate[] =>
  period.kind === "day"
    ? [period.start]
    : Array.from({ length: WEEK }, (_, i) => addDays(period.end, -i));

export const dayLabel = (money: MoneyFormat, d: CalendarDayView, today: IsoDate): string => {
  // The label opens with the cell's visible text: the day number, then the amount it shows.
  const spent =
    d.spentCents > 0
      ? ` ${money.formatDollars(d.spentCents)} spent`
      : d.spentCents < 0
        ? ` ${money.formatNet(d.spentCents)} credited`
        : "";
  const due =
    d.isFuture && d.bills.length > 0 ? ` ${money.formatDollars(d.futureBillCents)} due` : "";
  const bills = d.bills.length > 0 ? `, ${d.bills.map((b) => b.name).join(", ")}` : "";
  return `${Number(d.date.slice(8))}${spent}${due}, ${longDay(d.date, today)}${bills}`;
};

export const calendarDays = (
  core: Snapshot,
  period: Period,
  today: IsoDate,
  money: MoneyFormat,
) => {
  const view = (month: string) => calendarView(core, month, today, { whole: money.whole });
  const month = budgetMonth(period);
  const monthDays = view(month).days.filter((d) => d.inMonth);
  const spill = (dates: IsoDate[]) =>
    dates
      .filter((date) => periodContains(period, date))
      .map((date) => view(monthOf(date)).days.find((d) => d.date === date))
      .filter((d): d is CalendarDayView => d !== undefined);
  const firstDate = monthDays[0]?.date ?? `${month}-01`;
  const lastDate = monthDays.at(-1)?.date ?? `${month}-01`;
  const before = Array.from({ length: mondayRow(firstDate) }, (_, i) =>
    addDays(firstDate, i - mondayRow(firstDate)),
  );
  const after = Array.from({ length: WEEK - 1 - mondayRow(lastDate) }, (_, i) =>
    addDays(lastDate, i + 1),
  );
  const days = [...spill(before), ...monthDays, ...spill(after)];
  return { month, monthDays, days, firstDate, lastDate };
};

export const transferDays = (
  core: Snapshot,
  from: IsoDate,
  to: IsoDate,
): ((date: IsoDate) => boolean) => {
  const kinds = new Map(core.categories.map((c) => [c.id, c.kind as string]));
  const rows = otherInRange(core, from, to);
  return (date) => splitTransfers(rows.get(date) ?? [], kinds).transfers.length > 0;
};

export const calendarDayData = (
  core: Snapshot,
  days: CalendarDayView[],
  listed: IsoDate[],
  firstDate: IsoDate,
  today: IsoDate,
  money: MoneyFormat,
): DayData => {
  const from = listed.reduce((a, b) => (a < b ? a : b), listed[0] ?? firstDate);
  const to = listed.reduce((a, b) => (a > b ? a : b), listed[0] ?? firstDate);
  const bills = new Map<IsoDate, CalendarBill[]>();
  for (const month of new Set(listed.map(monthOf)))
    for (const d of calendarView(core, month, today, { whole: money.whole }).days) {
      const due = d.bills.filter((b) => !b.paid);
      if (d.inMonth && due.length > 0) bills.set(d.date, due);
    }
  return {
    core,
    categories: new Map(core.categories.map((c) => [c.id, c])),
    kinds: new Map(core.categories.map((c) => [c.id, c.kind as string])),
    counted: new Map(groupByDay(spendingRowsIn(core, from, to)).map((g) => [g.date, g.items])),
    other: otherInRange(core, from, to),
    bills,
    daySpent: new Map(days.map((d) => [d.date, d.spentCents])),
  };
};
