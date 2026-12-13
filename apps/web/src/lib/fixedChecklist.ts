import { calendarMonth, type IsoDate, type IsoMonth, type Snapshot } from "@finances/core";

export interface ChecklistRow {
  id: string;
  merchant: string;
  group: string;
  amountCents: number;
  status: "paid" | "due";
  date: IsoDate;
  categoryId: string | null;
}

export const billRows = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  off: string[],
): ChecklistRow[] => {
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const paid = new Map<string, ChecklistRow>();
  const due: ChecklistRow[] = [];
  for (const day of calendarMonth(snapshot, month, today)) {
    for (const bill of day.bills) {
      if (off.includes(bill.categoryId) || (bill.paid && day.date > today)) continue;
      const category = categories.get(bill.categoryId);
      const base = {
        merchant: bill.name,
        group: category?.group ?? "",
        categoryId: category?.variability === "fixed" ? category.id : null,
        date: day.date,
      };
      if (!bill.paid) {
        due.push({
          ...base,
          id: `due-${day.date}-${due.length}`,
          amountCents: bill.amountCents,
          status: "due",
        });
        continue;
      }
      const before = paid.get(bill.categoryId);
      paid.set(bill.categoryId, {
        ...base,
        id: `paid-${bill.categoryId}`,
        status: "paid",
        amountCents: (before?.amountCents ?? 0) + bill.amountCents,
      });
    }
  }
  return [...paid.values(), ...due].sort((a, b) => a.date.localeCompare(b.date));
};
