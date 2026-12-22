import {
  type BillRow,
  type BillState,
  billCardRows,
  billState,
  billTotalCents,
} from "../budget/bills.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { planView } from "./plan.ts";
import { apportionShown, shownCents, type ViewOptions } from "./rounding.ts";

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export interface BillRowView {
  id: string;
  categoryId: string;
  marked: boolean;
  carried: string | null;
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
  owedCents: number;
  exactCents: number;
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

export const shownBills = (rows: BillRow[], whole: boolean) => {
  const counted = apportionShown(
    rows.map((r) => r.planCents),
    whole,
  );
  return rows.map((r, i) => {
    const shown = counted[i] ?? 0;
    const paid = r.paidCents !== null;
    const covered = paid ? shown : shownCents(r.coveredCents, whole);
    return { shown, covered, total: paid ? covered : covered + shown };
  });
};

export const billsView = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
): BillsView => {
  const rows = billCardRows(snapshot, month, today);
  const dated = new Set(rows.filter((r) => !r.carried).map((r) => r.categoryId));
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
  const counted = shownBills(rows, whole);
  const views = rows.map((r, i): BillRowView => {
    const { shown, covered, total } = counted[i] as (typeof counted)[number];
    const paid = r.paidCents !== null;
    const expected = shownCents(r.expectedCents, whole);
    return {
      id: r.id,
      categoryId: r.categoryId,
      marked: r.marked === true,
      carried: r.carried ?? null,
      name: r.name,
      dueDate: r.dueDate,
      paid,
      status: billState(r),
      planCents: paid ? expected : r.carried ? total : shown,
      paidCents: paid ? shown : null,
      shownCents: shown,
      editPlanCents: r.lineCents,
      totalCents: total,
      coveredCents: covered,
      exactCents: billTotalCents(r),
      owedCents: paid ? 0 : shown - shownCents(r.clearedCents, whole),
      entry: r.entries.length === 1 && r.dueCount === 1 ? (r.entries[0] ?? null) : null,
    };
  });
  const paidCents = sum(views.map((r) => r.coveredCents));
  const left = sum(views.map((r) => r.owedCents)) + undatedLeft;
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
