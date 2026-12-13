import {
  type Category,
  type IsoDate,
  type IsoMonth,
  liveStreams,
  type RecurringStream,
  type Transaction,
} from "@finances/core";

export interface ChecklistRow {
  id: string;
  merchant: string;
  group: string;
  amountCents: number;
  status: "paid" | "due";
  date: IsoDate;
  categoryId: string | null;
}

const latest = (rows: Transaction[]): IsoDate =>
  rows.map((t) => t.date).sort((a, b) => b.localeCompare(a))[0] ?? "";

const fixedWithoutStream = (
  listed: ChecklistRow[],
  categories: Category[],
  spending: Transaction[],
  off: string[],
): ChecklistRow[] => {
  const streamed = new Set(listed.map((r) => r.categoryId));
  return categories
    .filter(
      (c) =>
        c.kind === "expense" &&
        c.variability === "fixed" &&
        !c.disabled &&
        !off.includes(c.id) &&
        !streamed.has(c.id),
    )
    .flatMap((c): ChecklistRow[] => {
      const own = spending.filter((t) => t.categoryId === c.id);
      const amountCents = own.reduce((total, t) => total - t.amountCents, 0);
      return amountCents > 0
        ? [
            {
              id: `category-${c.id}`,
              merchant: c.name,
              group: c.group,
              amountCents,
              status: "paid",
              date: latest(own),
              categoryId: c.id,
            },
          ]
        : [];
    });
};

export const fixedChecklist = (
  streams: RecurringStream[],
  categories: Category[],
  month: IsoMonth,
  today: IsoDate,
  { spending, off }: { spending: Transaction[]; off: string[] },
): ChecklistRow[] => {
  const income = new Set(categories.filter((c) => c.kind === "income").map((c) => c.id));
  const fixed = new Set(categories.filter((c) => c.variability === "fixed").map((c) => c.id));
  const groups = new Map(categories.map((c) => [c.id, c.group]));
  const listed = liveStreams(streams, today)
    .filter((s) => !(s.categoryId && income.has(s.categoryId)) && !off.includes(s.categoryId ?? ""))
    .flatMap((s): ChecklistRow[] => {
      const base = {
        id: s.id,
        merchant: s.merchant,
        group: groups.get(s.categoryId ?? "") ?? "",
        amountCents: Math.abs(s.amountCents),
        categoryId: fixed.has(s.categoryId ?? "") ? s.categoryId : null,
      };
      if (s.lastDate?.startsWith(month)) return [{ ...base, status: "paid", date: s.lastDate }];
      if (s.nextDate?.startsWith(month)) return [{ ...base, status: "due", date: s.nextDate }];
      return [];
    });
  return [...listed, ...fixedWithoutStream(listed, categories, spending, off)].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
};
