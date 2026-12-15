import { billDueDates } from "../budget/calendar.ts";
import { budgetFor } from "../budget/for-month.ts";
import { expenseTransactions } from "../budget/spend.ts";
import { daysBetween } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { shownCents, totalShownCents, type ViewOptions } from "./rounding.ts";

const WITHIN_DAYS = 7;
const SHARE_NUMERATOR = 1;
const SHARE_DENOMINATOR = 4;

export interface BillMatchInput {
  planCents: number;
  dueDate: IsoDate;
  payment: Transaction;
  sameCategory: boolean;
  streamMerchants: string[];
}

export const billMatches = ({
  planCents,
  dueDate,
  payment,
  sameCategory,
  streamMerchants,
}: BillMatchInput): boolean => {
  const paid = -payment.amountCents;
  const sameMerchant = streamMerchants.includes(payment.merchant.toLowerCase());
  const nearPlan =
    Math.abs(paid - planCents) * SHARE_DENOMINATOR <= planCents * SHARE_NUMERATOR && paid > 0;
  const nearDue = Math.abs(daysBetween(payment.date, dueDate)) <= WITHIN_DAYS;
  return (sameCategory || sameMerchant) && nearPlan && nearDue;
};

export interface BillRowView {
  categoryId: string;
  name: string;
  dueDate: IsoDate;
  paid: boolean;
  planCents: number;
  paidCents: number | null;
  shownCents: number;
  editPlanCents: number;
}

export interface BillsView {
  rows: BillRowView[];
  paidCents: number;
  leftCents: number;
}

export const billsView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): BillsView => {
  const dueDates = billDueDates(snapshot, month, today);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const payments = expenseTransactions(snapshot, true).filter((t) => t.amountCents < 0);
  const used = new Set<string>();
  const exact: Array<{ row: BillRowView; paid: number; plan: number }> = [];
  for (const l of budgetFor(snapshot, month).filter((b) => b.plannedCents > 0)) {
    const dueDate = dueDates.get(l.categoryId);
    if (!dueDate) continue;
    const streamMerchants = snapshot.recurring
      .filter((s) => s.categoryId === l.categoryId)
      .map((s) => s.merchant.toLowerCase());
    const match = payments
      .filter(
        (t) =>
          !used.has(t.id) &&
          billMatches({
            planCents: l.plannedCents,
            dueDate,
            payment: t,
            sameCategory: t.categoryId === l.categoryId,
            streamMerchants,
          }),
      )
      .sort(
        (a, b) =>
          Math.abs(daysBetween(a.date, dueDate)) - Math.abs(daysBetween(b.date, dueDate)) ||
          Math.abs(-a.amountCents - l.plannedCents) - Math.abs(-b.amountCents - l.plannedCents),
      )[0];
    if (match) used.add(match.id);
    const paid = match ? -match.amountCents : 0;
    exact.push({
      paid,
      plan: l.plannedCents,
      row: {
        categoryId: l.categoryId,
        name: names.get(l.categoryId) ?? l.categoryId,
        dueDate,
        paid: match !== undefined,
        planCents: shownCents(l.plannedCents, whole),
        paidCents: match ? shownCents(paid, whole) : null,
        shownCents: shownCents(match ? paid : l.plannedCents, whole),
        editPlanCents: l.plannedCents,
      },
    });
  }
  exact.sort((a, b) => a.row.dueDate.localeCompare(b.row.dueDate));
  return {
    rows: exact.map((e) => e.row),
    paidCents: totalShownCents(
      exact.filter((e) => e.row.paid).map((e) => e.paid),
      whole,
    ),
    leftCents: totalShownCents(
      exact.filter((e) => !e.row.paid).map((e) => e.plan),
      whole,
    ),
  };
};
