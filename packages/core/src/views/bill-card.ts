import type { BillRowView, BillsView } from "./bills.ts";
import type { CellEdit } from "./cell-edit.ts";
import type { BillGroup, PlanRowView, PlanSectionView } from "./plan.ts";
import { apportionShown } from "./rounding.ts";

export interface BillCardRow {
  key: string;
  kind: "bill" | "plan" | "rest";
  categoryId: string;
  name: string;
  amountCents: number;
  paidCents: number;
  label: string;
  edit: CellEdit | null;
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

const billEdit = ({ paid, entry, coveredCents }: BillRowView): CellEdit | null =>
  paid || !entry || coveredCents !== 0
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
});

interface Rest {
  categoryId: string;
  name: string;
  label: string;
  edit: CellEdit | null;
  spentCents: number;
}

const restRow = (of: Rest, amountCents: number): BillCardRow => ({
  ...of,
  key: `${of.categoryId}/rest`,
  label: `${of.label} beyond bills`,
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
  const shownRow = (b: BillRowView, amountCents: number) =>
    billRow(b, amountCents, b.marked ? `${b.name} bill` : rest.label);
  const counted = bills.map((b) => b.totalCents);
  const above = plannedCents - sum(counted);
  if (restCents < 0) return bills.map((b, i) => shownRow(b, counted[i] ?? 0));
  if (restCents > 0 && above > 0)
    return [...bills.map((b, i) => shownRow(b, counted[i] ?? 0)), restRow(rest, above)];
  const fitted = apportionShown(counted, above !== 0, plannedCents);
  return bills.map((b, i) => shownRow(b, fitted[i] ?? 0));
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
  const label = row.label ?? row.name;
  if (unbudgeted) return [billRow(bill, bill.totalCents, label)];
  return billRows([bill], planned, row.restCents ?? 0, {
    categoryId: row.id,
    name: row.name,
    label,
    edit: row.edit ?? null,
    spentCents: row.unbilledCents ?? 0,
  });
};

const alone = (row: BillCardRow, _: number, rows: BillCardRow[]): BillCardRow =>
  rows.some((o) => o !== row && o.kind === "bill" && o.categoryId === row.categoryId)
    ? { ...row, edit: null }
    : row;

const groupRows = (marked: BillRowView[], groups: BillGroup[] | undefined): BillCardRow[] => {
  if (!groups) return marked.map((b) => billRow(b, b.totalCents, `${b.name} bill`)).map(alone);
  return groups.flatMap((g) =>
    billRows(
      marked.filter((b) => b.categoryId === g.categoryId),
      g.plannedCents,
      g.restCents,
      { categoryId: g.categoryId, name: g.name, label: g.name, edit: null, spentCents: 0 },
    ).map(alone),
  );
};

const byDate = (a: BillCardRow, b: BillCardRow): number =>
  (a.bill?.dueDate ?? "9").localeCompare(b.bill?.dueDate ?? "9") || a.name.localeCompare(b.name);

const apart = (rows: BillCardRow[]): BillCardRow[] =>
  rows.map((row, i) => {
    const same = (other: BillCardRow) => other.edit !== null && other.label === row.label;
    const nth = rows.slice(0, i + 1).filter(same).length;
    return row.edit && nth > 1 ? { ...row, label: `${row.label} ${nth}` } : row;
  });

type CardSection = Pick<PlanSectionView, "rows" | "unbudgeted" | "unlisted">;

export const billCard = (fixed: CardSection | undefined, view: BillsView): BillCard => {
  const unbudgeted = fixed?.unbudgeted === true;
  const due = view.rows.filter((r) => !r.carried);
  const own = new Map(due.filter((r) => !r.marked).map((r) => [r.categoryId, r]));
  const rows = [
    ...(fixed?.rows ?? []).flatMap((r) => categoryRows(r, own.get(r.id), unbudgeted)),
    ...groupRows(
      due.filter((r) => r.marked),
      unbudgeted ? undefined : fixed?.unlisted?.groups,
    ),
    ...view.rows.filter((r) => r.carried).map((r) => billRow(r, r.totalCents)),
  ].sort(byDate);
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
