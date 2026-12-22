import type { BillRowView, BillsView } from "./bills.ts";
import type { CellEdit } from "./cell-edit.ts";
import type { PlanRowView, PlanSectionView } from "./plan.ts";
import { apportionShown } from "./rounding.ts";

export interface BillCardRow {
  key: string;
  kind: "bill" | "plan";
  categoryId: string;
  name: string;
  amountCents: number;
  paidCents: number;
  label: string;
  edit: CellEdit | null;
  spentCents: number;
  exactCents: number;
  bill?: BillRowView;
}

export interface BillCard {
  rows: BillCardRow[];
  paidCents: number;
  totalCents: number;
}

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

const within = (cents: number, max: number): number => Math.max(0, Math.min(cents, max));

const billEdit = ({ paid, entry, coveredCents, owedCents }: BillRowView): CellEdit | null =>
  paid || !entry || coveredCents !== 0 || owedCents === 0
    ? null
    : { kind: "bill", entryId: entry.id, priceCents: entry.amountCents };

const billRow = (bill: BillRowView, amountCents: number, label = bill.name): BillCardRow => ({
  key: bill.carried ?? bill.id,
  kind: "bill",
  categoryId: bill.categoryId,
  name: bill.name,
  amountCents,
  paidCents: bill.paid ? amountCents : within(bill.coveredCents, amountCents),
  label,
  edit: billEdit(bill),
  spentCents: 0,
  exactCents: bill.exactCents,
  bill,
});

const planRow = (row: PlanRowView, amountCents: number): BillCardRow => ({
  key: row.id,
  kind: "plan",
  categoryId: row.id,
  name: row.name,
  amountCents,
  paidCents: within(row.unbilledCents ?? row.spentCents, amountCents),
  label: row.label ?? row.name,
  edit: row.edit ?? null,
  spentCents: row.spentCents,
  exactCents: row.exactCents ?? amountCents,
});

const categoryRows = (
  row: PlanRowView,
  bill: BillRowView | undefined,
  unbudgeted: boolean,
): BillCardRow[] => {
  if (bill) return [billRow(bill, bill.totalCents, row.label ?? row.name)];
  const planned = unbudgeted ? 0 : Math.max(0, row.planCents + row.rolloverCents);
  const spent = Math.max(0, row.unbilledCents ?? row.spentCents);
  return [planRow(row, unbudgeted ? spent : planned)];
};

const alone = (row: BillCardRow, _: number, rows: BillCardRow[]): BillCardRow =>
  rows.some((o) => o !== row && o.kind === "bill" && o.categoryId === row.categoryId)
    ? { ...row, edit: null }
    : row;

const markedRows = (marked: BillRowView[]): BillCardRow[] =>
  marked.map((b) => billRow(b, b.totalCents, `${b.name} bill`)).map(alone);

const byDate = (a: BillCardRow, b: BillCardRow): number =>
  (a.bill?.dueDate ?? "9").localeCompare(b.bill?.dueDate ?? "9") || a.name.localeCompare(b.name);

const apart = (rows: BillCardRow[]): BillCardRow[] =>
  rows.map((row, i) => {
    const same = (other: BillCardRow) => other.edit !== null && other.label === row.label;
    const nth = rows.slice(0, i + 1).filter(same).length;
    return row.edit && nth > 1 ? { ...row, label: `${row.label} ${nth}` } : row;
  });

type CardSection = Pick<PlanSectionView, "rows" | "unbudgeted"> &
  Partial<Pick<PlanSectionView, "plannedCents" | "exactPlannedCents">>;

const sharing = (rows: BillCardRow[], fixed: CardSection | undefined): BillCardRow[] => {
  const exact = rows.map((r) => r.exactCents);
  if (!fixed || fixed.unbudgeted || sum(exact) !== fixed.exactPlannedCents) return rows;
  const target = fixed.plannedCents;
  if (target === undefined || sum(rows.map((r) => r.amountCents)) === target) return rows;
  const shares = apportionShown(exact, true, target);
  return rows.map((r, i) => {
    const amountCents = shares[i] ?? 0;
    const full = r.amountCents > 0 && r.paidCents === r.amountCents;
    return { ...r, amountCents, paidCents: full ? amountCents : within(r.paidCents, amountCents) };
  });
};

export const billCard = (fixed: CardSection | undefined, view: BillsView): BillCard => {
  const unbudgeted = fixed?.unbudgeted === true;
  const due = view.rows.filter((r) => !r.carried);
  const own = new Map(due.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const counted = [
    ...(fixed?.rows ?? []).flatMap((r) => categoryRows(r, own.get(r.id), unbudgeted)),
    ...markedRows(due.filter((r) => r.marked)),
    ...view.rows.filter((r) => r.carried).map((r) => billRow(r, r.totalCents)),
  ].sort(byDate);
  const rows = sharing(counted, fixed);
  return {
    rows: apart(rows),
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
