import { type BillState, billCardRows, billState } from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { planView } from "./plan.ts";
import { apportionShown, shownCents, type ViewOptions } from "./rounding.ts";

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export interface BillRowView {
  id: string;
  categoryId: string;
  marked: boolean;
  name: string;
  dueDate: IsoDate;
  paid: boolean;
  status: BillState;
  planCents: number;
  paidCents: number | null;
  shownCents: number;
  editPlanCents: number;
  totalCents: number;
  coveredCents: number;
  entry: { id: string; amountCents: number } | null;
}

export interface BillsView {
  rows: BillRowView[];
  markedPaidCents: number;
  markedCents: number;
  paidCents: number;
  leftCents: number;
  totalCents: number;
}

export const billsView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): BillsView => {
  const rows = billCardRows(snapshot, month, today);
  const dated = new Set(rows.map((r) => r.categoryId));
  // Planned fixed categories with no due date still count, as on the Bills card header.
  const undatedLeft = sum(
    (
      planView(snapshot, month, { whole, today }).sections.find((s) => s.key === "fixed")?.rows ??
      []
    )
      .filter((r) => !dated.has(r.id))
      .map((r) => Math.min(r.leftCents, Math.max(0, r.planCents + r.rolloverCents))),
  );
  // One apportioning pass over what each bill counts for, paid or still owed, so every total below
  // is the sum of the rows shown.
  const counted = apportionShown(
    rows.map((r) => r.planCents),
    whole,
  );
  const views = rows.map((r, i): BillRowView => {
    const shown = counted[i] ?? 0;
    const paid = r.paidCents !== null;
    const expected = shownCents(r.expectedCents, whole);
    const covered = paid ? shown : shownCents(r.coveredCents, whole);
    return {
      id: r.id,
      categoryId: r.categoryId,
      marked: r.marked === true,
      name: r.name,
      dueDate: r.dueDate,
      paid,
      status: billState(r),
      planCents: paid ? expected : shown,
      paidCents: paid ? shown : null,
      shownCents: shown,
      editPlanCents: r.lineCents,
      totalCents: paid ? covered : covered + shown,
      coveredCents: covered,
      entry: r.entries.length === 1 ? (r.entries[0] ?? null) : null,
    };
  });
  const paidCents = sum(views.map((r) => r.coveredCents));
  const left = sum(views.filter((r) => !r.paid).map((r) => r.shownCents)) + undatedLeft;
  const own = views.filter((r) => r.marked);
  return {
    markedPaidCents: sum(own.map((r) => r.coveredCents)),
    markedCents: sum(own.map((r) => r.totalCents)),
    rows: views,
    paidCents,
    leftCents: left,
    totalCents: paidCents + left,
  };
};
