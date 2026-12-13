import {
  type Category,
  type IsoDate,
  type IsoMonth,
  liveStreams,
  type RecurringStream,
} from "@finances/core";

export interface ChecklistRow {
  id: string;
  merchant: string;
  amountCents: number;
  status: "paid" | "due";
  date: IsoDate;
}

export const fixedChecklist = (
  streams: RecurringStream[],
  categories: Category[],
  month: IsoMonth,
  today: IsoDate,
): ChecklistRow[] => {
  const income = new Set(categories.filter((c) => c.kind === "income").map((c) => c.id));
  return liveStreams(streams, today)
    .filter((s) => !(s.categoryId && income.has(s.categoryId)))
    .flatMap((s): ChecklistRow[] => {
      const base = { id: s.id, merchant: s.merchant, amountCents: Math.abs(s.amountCents) };
      if (s.lastDate?.startsWith(month)) return [{ ...base, status: "paid", date: s.lastDate }];
      if (s.nextDate?.startsWith(month)) return [{ ...base, status: "due", date: s.nextDate }];
      return [];
    })
    .sort((a, b) =>
      a.status === b.status ? a.date.localeCompare(b.date) : a.status === "due" ? -1 : 1,
    );
};
