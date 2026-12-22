import type { Transaction } from "../domain.ts";
import type { ScheduleEntry } from "./index.ts";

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
