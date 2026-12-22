import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { liveStreams } from "../recurring/live.ts";
import { billMatches, closestMatch } from "./bill-match.ts";
import { type BillDue, billDues, billIds, dueIn } from "./bill-schedule.ts";
import { budgetFor } from "./for-month.ts";
import { withoutFees } from "./monthly-bills.ts";
import { countedIn, expenseTransactions, spentCents } from "./spend.ts";

export interface BillRow {
  id: string;
  categoryId: string;
  marked?: true;
  name: string;
  dueDate: IsoDate;
  planCents: number;
  lineCents: number;
  paidCents: number | null;
}

export type BillState = "paid" | "late" | "upcoming";

export const billState = (row: BillRow, today: IsoDate): BillState =>
  row.paidCents !== null ? "paid" : row.dueDate < today ? "late" : "upcoming";

/**
 * A monthly bill is paid by any charge in its category that month, for the sum of the month's
 * charges. A fee alone does not pay it.
 */
const paidByCategory = (inMonth: Transaction[], categoryId: string, planCents: number) => {
  const charges = inMonth.filter((t) => t.categoryId === categoryId && t.amountCents < 0);
  return withoutFees(charges, planCents).length > 0
    ? { cents: spentCents(charges), rows: charges }
    : null;
};

export const billRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const dues = billDues(snapshot, month, today);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l.plannedCents]));
  const expenses = expenseTransactions(snapshot, true);
  const inMonth = countedIn(expenses, month);
  const planOf = (id: string, due: BillDue): number => {
    const line = lines.get(id) ?? 0;
    return line > 0 ? line : due.streamCents;
  };
  const byCategory = new Map(
    [...dues].flatMap(([id, due]) => {
      const paid = due.otherCadence ? null : paidByCategory(inMonth, id, planOf(id, due));
      return paid ? [[id, paid] as const] : [];
    }),
  );
  const used = new Set([...byCategory.values()].flatMap((p) => p.rows.map((t) => t.id)));
  const payments = expenses.filter((t) => t.amountCents < 0);
  return [...dues]
    .flatMap(([categoryId, due]): BillRow[] => {
      const line = lines.get(categoryId) ?? due.streamCents;
      const planCents = planOf(categoryId, due);
      if (planCents <= 0) return [];
      let paidCents = byCategory.get(categoryId)?.cents ?? null;
      if (paidCents === null) {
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
        paidCents = match ? -match.amountCents : null;
      }
      return [
        {
          id: categoryId,
          categoryId,
          name: names.get(categoryId) ?? categoryId,
          dueDate: due.date,
          planCents,
          lineCents: line,
          paidCents,
        },
      ];
    })
    .sort((x, y) => x.dueDate.localeCompare(y.dueDate));
};

export const markedBillRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const bills = billIds(snapshot);
  const payments = expenseTransactions(snapshot, true).filter((t) => t.amountCents < 0);
  return liveStreams(snapshot.recurring, today)
    .filter((s) => s.confirmed && !bills.has(s.categoryId ?? ""))
    .flatMap((stream): BillRow[] => {
      const dueDate = dueIn(stream, month);
      if (!dueDate) return [];
      const planCents = Math.abs(stream.amountCents);
      const match = closestMatch(
        payments.filter((t) =>
          billMatches({
            planCents,
            dueDate,
            payment: t,
            sameCategory: false,
            streamMerchants: [stream.merchant.toLowerCase()],
          }),
        ),
        dueDate,
        planCents,
      );
      return [
        {
          id: stream.id,
          categoryId: stream.categoryId ?? "",
          marked: true,
          name: stream.merchant,
          dueDate,
          planCents,
          lineCents: planCents,
          paidCents: match ? -match.amountCents : null,
        },
      ];
    });
};

export const billCardRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const fixed = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  return [
    ...billRows(snapshot, month, today).filter((r) => fixed.has(r.categoryId)),
    ...markedBillRows(snapshot, month, today),
  ].sort((x, y) => x.dueDate.localeCompare(y.dueDate));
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
