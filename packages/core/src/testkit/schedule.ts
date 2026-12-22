import type { Cadence, RecurringStream, Transaction } from "../domain.ts";
import type { ScheduleEntry } from "../schedule/index.ts";

export const row = (
  date: string,
  amountCents: number,
  merchant: string,
  over: Partial<Transaction> = {},
): Transaction => ({
  id: `${merchant}|${date}|${amountCents}`,
  accountId: "a1",
  date,
  amountCents,
  merchant,
  rawDescription: merchant,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

export const rows = (
  dates: string[],
  amountCents: number,
  merchant: string,
  over: Partial<Transaction> = {},
) => dates.map((date) => row(date, amountCents, merchant, over));

export const monthly = (day: number | "last") => ({ every: "month", interval: 1, day }) as const;

export const entry = (
  over: Partial<ScheduleEntry> & Pick<ScheduleEntry, "amountCents" | "anchor">,
): ScheduleEntry => ({
  id: over.name ?? "e1",
  kind: over.amountCents > 0 ? "paycheck" : "bill",
  name: "Northwind",
  payees: [over.name ?? "Northwind"],
  categoryId: null,
  accountId: "a1",
  amountVaries: false,
  amountFrom: null,
  cadence: monthly(1),
  endsOn: null,
  state: "confirmed",
  strength: null,
  dismissedEdits: [],
  ...over,
});

const everyMonths = (interval: 1 | 3 | 12, date: string) =>
  ({ every: "month", interval, day: Number(date.slice(8)) }) as const;

const cadenceOf = (cadence: Cadence, date: string): ScheduleEntry["cadence"] => {
  if (cadence === "weekly") return { every: "week", interval: 1 };
  if (cadence === "biweekly") return { every: "week", interval: 2 };
  if (cadence === "semimonthly") return { every: "half-month", days: [1, 15] };
  return everyMonths(cadence === "quarterly" ? 3 : cadence === "annual" ? 12 : 1, date);
};

export const scheduleFrom = (streams: RecurringStream[]): ScheduleEntry[] =>
  streams.map((s) => {
    const anchor = s.nextDate ?? s.lastDate ?? "2026-01-01";
    return entry({
      id: s.id,
      name: s.merchant,
      categoryId: s.categoryId,
      accountId: s.accountId,
      amountCents: s.amountCents,
      cadence: cadenceOf(s.cadence, anchor),
      anchor,
      state: s.rejected ? "dismissed" : "confirmed",
    });
  });
