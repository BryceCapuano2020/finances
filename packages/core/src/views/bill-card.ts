import type { BillRowView, BillsView } from "./bills.ts";
import type { PlanRowView, PlanSectionView } from "./plan.ts";
import { apportionShown } from "./rounding.ts";

export interface BillCardRow {
  key: string;
  kind: "bill" | "plan" | "rest";
  categoryId: string;
  name: string;
  amountCents: number;
  paidCents: number;
  editCents: number;
  spentCents: number;
  bill?: BillRowView;
}

export interface BillCard {
  rows: BillCardRow[];
  paidCents: number;
  totalCents: number;
}

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

const billRow = (bill: BillRowView, amountCents: number): BillCardRow => ({
  key: bill.id,
  kind: "bill",
  categoryId: bill.categoryId,
  name: bill.name,
  amountCents,
  paidCents: bill.paid ? amountCents : Math.min(bill.coveredCents, amountCents),
  editCents: bill.editPlanCents,
  spentCents: 0,
  bill,
});

const planRow = (row: PlanRowView, kind: "plan" | "rest", amountCents: number): BillCardRow => ({
  key: kind === "rest" ? `${row.id}/rest` : row.id,
  kind,
  categoryId: row.id,
  name: row.name,
  amountCents,
  paidCents: Math.min(row.unbilledCents ?? row.spentCents, amountCents),
  editCents: row.editPlanCents,
  spentCents: row.spentCents,
});

const categoryRows = (
  row: PlanRowView,
  bill: BillRowView | undefined,
  unbudgeted: boolean,
): BillCardRow[] => {
  const planned = unbudgeted ? 0 : Math.max(0, row.planCents + row.rolloverCents);
  if (!bill) {
    const spent = Math.max(0, row.unbilledCents ?? row.spentCents);
    return [planRow(row, "plan", unbudgeted ? spent : planned)];
  }
  const rest = row.aboveBills && !unbudgeted ? planned - bill.totalCents : 0;
  if (rest > 0) return [billRow(bill, bill.totalCents), planRow(row, "rest", rest)];
  return [billRow(bill, unbudgeted ? bill.totalCents : planned)];
};

const markedRows = (marked: BillRowView[], headerCents: number | undefined): BillCardRow[] => {
  const own = marked.map((b) => b.totalCents);
  const amounts =
    headerCents === undefined || headerCents === sum(own)
      ? own
      : apportionShown(own, true, headerCents);
  return marked.map((b, i) => billRow(b, amounts[i] ?? 0));
};

const byDate = (a: BillCardRow, b: BillCardRow): number =>
  (a.bill?.dueDate ?? "9").localeCompare(b.bill?.dueDate ?? "9") || a.name.localeCompare(b.name);

type CardSection = Pick<PlanSectionView, "rows" | "unbudgeted" | "unlisted">;

export const billCard = (fixed: CardSection | undefined, view: BillsView): BillCard => {
  const unbudgeted = fixed?.unbudgeted === true;
  const own = new Map(view.rows.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const rows = [
    ...(fixed?.rows ?? []).flatMap((r) => categoryRows(r, own.get(r.id), unbudgeted)),
    ...markedRows(
      view.rows.filter((r) => r.marked),
      unbudgeted ? undefined : fixed?.unlisted?.plannedCents,
    ),
  ].sort(byDate);
  return {
    rows,
    paidCents: sum(rows.map((r) => r.paidCents)),
    totalCents: sum(rows.map((r) => r.amountCents)),
  };
};

export const billsCardFigures = (
  fixed: CardSection | undefined,
  view: BillsView,
): Pick<BillCard, "paidCents" | "totalCents"> => {
  const { paidCents, totalCents } = billCard(fixed, view);
  return { paidCents, totalCents };
};
