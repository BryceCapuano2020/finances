import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { billMatches, closestMatch } from "./bill-match.ts";
import { billDues } from "./bill-schedule.ts";
import { budgetFor } from "./for-month.ts";
import { expenseTransactions } from "./spend.ts";

export interface BillRow {
  categoryId: string;
  name: string;
  dueDate: IsoDate;
  planCents: number;
  lineCents: number;
  paidCents: number | null;
}

export const billRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const dues = billDues(snapshot, month, today);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l.plannedCents]));
  const payments = expenseTransactions(snapshot, true).filter((t) => t.amountCents < 0);
  const used = new Set<string>();
  return [...dues]
    .flatMap(([categoryId, due]): BillRow[] => {
      const line = lines.get(categoryId) ?? due.streamCents;
      const planCents = line > 0 ? line : due.streamCents;
      if (planCents <= 0) return [];
      const match = closestMatch(
        payments.filter(
          (t) =>
            !used.has(t.id) &&
            billMatches({
              planCents,
              dueDate: due.date,
              payment: t,
              sameCategory: t.categoryId === categoryId,
              streamMerchants: due.merchants,
            }),
        ),
        due.date,
        planCents,
      );
      if (match) used.add(match.id);
      return [
        {
          categoryId,
          name: names.get(categoryId) ?? categoryId,
          dueDate: due.date,
          planCents,
          lineCents: line,
          paidCents: match ? -match.amountCents : null,
        },
      ];
    })
    .sort((x, y) => x.dueDate.localeCompare(y.dueDate));
};

export const billCardRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const fixed = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return billRows(snapshot, month, today).filter((r) => fixed.has(r.categoryId));
};

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export const billsPaid = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): { paidCents: number; totalCents: number } => {
  const rows = billCardRows(snapshot, month, today);
  const paidCents = sum(rows.map((r) => r.paidCents ?? 0));
  const leftCents = sum(rows.filter((r) => r.paidCents === null).map((r) => r.planCents));
  return { paidCents, totalCents: paidCents + leftCents };
};

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number => {
  const { paidCents, totalCents } = billsPaid(snapshot, month, today);
  return totalCents - paidCents;
};

export interface ExtraBill {
  paidCents: number;
  dueCents: number;
}

export const extraBills = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): Map<string, ExtraBill> => {
  const fixed = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return new Map(
    billRows(snapshot, month, today)
      .filter((r) => !fixed.has(r.categoryId))
      .map((r) => [
        r.categoryId,
        r.paidCents === null
          ? { paidCents: 0, dueCents: r.planCents }
          : { paidCents: r.paidCents, dueCents: 0 },
      ]),
  );
};
