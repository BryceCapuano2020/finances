import {
  calendarMonth,
  type IsoDate,
  type IsoMonth,
  type Snapshot,
  unplannedFixedIds,
} from "@finances/core";

export interface ChecklistRow {
  id: string;
  name: string;
  transactionId: string | null;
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
  const lastCharge = new Map<string, { id: string; date: IsoDate }>();
  for (const t of snapshot.transactions) {
    const key = t.merchant.trim().toLowerCase();
    const seen = lastCharge.get(key);
    if (t.amountCents < 0 && t.date <= today && (!seen || t.date >= seen.date))
      lastCharge.set(key, { id: t.id, date: t.date });
  }
  const paid = new Map<string, ChecklistRow>();
  const due: ChecklistRow[] = [];
  const unplanned = unplannedFixedIds(snapshot, month);
  for (const day of calendarMonth(snapshot, month, today)) {
    for (const bill of day.bills) {
      if (
        off.includes(bill.categoryId) ||
        unplanned.has(bill.categoryId) ||
        (bill.paid && day.date > today)
      )
        continue;
      const category = categories.get(bill.categoryId);
      const base = {
        name: bill.name,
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
          transactionId: lastCharge.get(bill.name.trim().toLowerCase())?.id ?? null,
        });
        continue;
      }
      const before = paid.get(bill.categoryId);
      paid.set(bill.categoryId, {
        ...base,
        id: `paid-${bill.categoryId}`,
        status: "paid",
        transactionId: null,
        amountCents: (before?.amountCents ?? 0) + bill.amountCents,
      });
    }
  }
  return [...paid.values(), ...due].sort((a, b) => a.date.localeCompare(b.date));
};
