import type { BillRowView, BillsView } from "./bills.ts";
import type { BillGroup, PlanRowView, PlanSectionView } from "./plan.ts";
import { apportionShown } from "./rounding.ts";

export interface BillCardRow {
  key: string;
  kind: "bill" | "plan" | "rest";
  categoryId: string;
  name: string;
  amountCents: number;
  paidCents: number;
  editCents: number | null;
  spentCents: number;
  bill?: BillRowView;
}

export interface BillCard {
  rows: BillCardRow[];
  paidCents: number;
  totalCents: number;
}

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

const within = (cents: number, max: number): number => Math.max(0, Math.min(cents, max));

const billRow = (bill: BillRowView, amountCents: number): BillCardRow => ({
  key: bill.id,
  kind: "bill",
  categoryId: bill.categoryId,
  name: bill.name,
  amountCents,
  paidCents: bill.paid ? amountCents : within(bill.coveredCents, amountCents),
  editCents: bill.editPlanCents,
  spentCents: 0,
  bill,
});

const planRow = (row: PlanRowView, amountCents: number): BillCardRow => ({
  key: row.id,
  kind: "plan",
  categoryId: row.id,
  name: row.name,
  amountCents,
  paidCents: within(row.unbilledCents ?? row.spentCents, amountCents),
  editCents: row.editPlanCents,
  spentCents: row.spentCents,
});

interface Rest {
  categoryId: string;
  name: string;
  editCents: number | null;
  spentCents: number;
}

const restRow = (of: Rest, amountCents: number): BillCardRow => ({
  ...of,
  key: `${of.categoryId}/rest`,
  kind: "rest",
  amountCents,
  paidCents: within(of.spentCents, amountCents),
});

const billRows = (
  bills: BillRowView[],
  plannedCents: number,
  restCents: number,
  rest: Rest,
): BillCardRow[] => {
  const counted = bills.map((b) => b.totalCents);
  const above = plannedCents - sum(counted);
  if (restCents < 0) return bills.map((b, i) => billRow(b, counted[i] ?? 0));
  if (restCents > 0 && above > 0)
    return [...bills.map((b, i) => billRow(b, counted[i] ?? 0)), restRow(rest, above)];
  const fitted = apportionShown(counted, above !== 0, plannedCents);
  return bills.map((b, i) => billRow(b, fitted[i] ?? 0));
};

const categoryRows = (
  row: PlanRowView,
  bill: BillRowView | undefined,
  unbudgeted: boolean,
): BillCardRow[] => {
  const planned = unbudgeted ? 0 : Math.max(0, row.planCents + row.rolloverCents);
  if (!bill) {
    const spent = Math.max(0, row.unbilledCents ?? row.spentCents);
    return [planRow(row, unbudgeted ? spent : planned)];
  }
  if (unbudgeted) return [billRow(bill, bill.totalCents)];
  return billRows([bill], planned, row.restCents ?? 0, {
    categoryId: row.id,
    name: row.name,
    editCents: row.editPlanCents,
    spentCents: row.unbilledCents ?? 0,
  });
};

const groupRows = (marked: BillRowView[], groups: BillGroup[] | undefined): BillCardRow[] => {
  if (!groups) return marked.map((b) => billRow(b, b.totalCents));
  return groups.flatMap((g) =>
    billRows(
      marked.filter((b) => b.categoryId === g.categoryId),
      g.plannedCents,
      g.restCents,
      { categoryId: g.categoryId, name: g.name, editCents: null, spentCents: 0 },
    ),
  );
};

const byDate = (a: BillCardRow, b: BillCardRow): number =>
  (a.bill?.dueDate ?? "9").localeCompare(b.bill?.dueDate ?? "9") || a.name.localeCompare(b.name);

type CardSection = Pick<PlanSectionView, "rows" | "unbudgeted" | "unlisted">;

export const billCard = (fixed: CardSection | undefined, view: BillsView): BillCard => {
  const unbudgeted = fixed?.unbudgeted === true;
  const own = new Map(view.rows.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const rows = [
    ...(fixed?.rows ?? []).flatMap((r) => categoryRows(r, own.get(r.id), unbudgeted)),
    ...groupRows(
      view.rows.filter((r) => r.marked),
      unbudgeted ? undefined : fixed?.unlisted?.groups,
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
