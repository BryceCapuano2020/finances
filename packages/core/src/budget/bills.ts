import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { settlingRows, unpaidCents } from "../schedule/index.ts";
import { duesIn, type EntryDue, LONGEST_LATE_MONTHS, monthBills } from "./dues.ts";
import { budgetFor } from "./for-month.ts";

export interface BillPaid {
  id: string;
  categoryId: string;
  cents: number;
}

export interface BillRow {
  id: string;
  categoryId: string;
  marked?: true;
  carried?: string;
  name: string;
  dueDate: IsoDate;
  planCents: number;
  lineCents: number;
  expectedCents: number;
  scheduledCents: number;
  coveredCents: number;
  clearedCents: number;
  paidCents: number | null;
  late: boolean;
  entries: { id: string; amountCents: number }[];
  dueCount: number;
  payments: BillPaid[];
}

export type BillState = "paid" | "late" | "upcoming";

export const billState = (row: BillRow): BillState =>
  row.paidCents !== null ? "paid" : row.late ? "late" : "upcoming";

const sum = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export const isCleared = (row: BillRow): boolean =>
  row.paidCents === null && row.clearedCents > 0 && row.clearedCents >= row.planCents;

export const billTotalCents = (row: BillRow): number =>
  row.coveredCents + (row.paidCents === null ? row.planCents : 0);

const plannedForDue = ({ entry, dueOn, status, expectedCents }: EntryDue): number =>
  status === "paid" && entry.amountFrom !== null && dueOn < entry.amountFrom
    ? expectedCents
    : Math.abs(entry.amountCents);

export const billedElsewhere = (rows: BillRow[]): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const row of rows)
    for (const p of row.payments)
      if (row.marked || p.categoryId !== row.categoryId)
        totals.set(p.categoryId, (totals.get(p.categoryId) ?? 0) + p.cents);
  return totals;
};

const fixedIds = (snapshot: Snapshot): Set<string> =>
  new Set(snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id));

const rowsOf = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  keyOf: (due: EntryDue) => string | null,
): [string, EntryDue[]][] => {
  const groups = new Map<string, EntryDue[]>();
  for (const due of monthBills(snapshot, month, today)) {
    const key = keyOf(due);
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), due]);
  }
  return [...groups];
};

const rowFrom = (
  snapshot: Snapshot,
  id: string,
  name: string,
  line: number | undefined,
  dues: EntryDue[],
) => {
  const categories = new Map(settlingRows(snapshot).map((t) => [t.id, t.categoryId ?? ""]));
  const unpaid = dues.filter((d) => d.status !== "paid");
  const expectedCents = sum(dues.map((d) => d.expectedCents));
  const paidCents = unpaid.length === 0 ? sum(dues.map((d) => d.paidCents)) : null;
  return {
    id,
    categoryId: dues[0]?.entry.categoryId ?? "",
    name,
    dueDate: (unpaid.find((d) => !d.cleared) ?? unpaid[0] ?? (dues[0] as EntryDue)).dueOn,
    planCents: paidCents ?? sum(dues.map(unpaidCents)),
    lineCents: line ?? sum(dues.map(plannedForDue)),
    expectedCents,
    scheduledCents: sum(dues.map(plannedForDue)),
    coveredCents: sum(dues.map((d) => d.paidCents)),
    clearedCents: sum(dues.filter((d) => d.cleared).map(unpaidCents)),
    paidCents,
    late: unpaid.some((d) => d.status === "late" && !d.cleared),
    entries: [...new Map(dues.map((d) => [d.entryId, d.entry])).values()].map((e) => ({
      id: e.id,
      amountCents: Math.abs(e.amountCents),
    })),
    dueCount: dues.length,
    payments: dues.flatMap((d) =>
      d.payments.map((p) => ({
        id: p.transactionId,
        categoryId: categories.get(p.transactionId) ?? "",
        cents: -p.cents,
      })),
    ),
  } satisfies BillRow;
};

const byDate = (rows: BillRow[]) => rows.sort((x, y) => x.dueDate.localeCompare(y.dueDate));

export const billRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const fixed = fixedIds(snapshot);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l.plannedCents]));
  return byDate(
    rowsOf(snapshot, month, today, ({ entry }) =>
      fixed.has(entry.categoryId ?? "") ? entry.categoryId : null,
    ).map(([id, dues]) => rowFrom(snapshot, id, names.get(id) ?? id, lines.get(id), dues)),
  );
};

export const markedBillRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] => {
  const fixed = fixedIds(snapshot);
  return byDate(
    rowsOf(snapshot, month, today, ({ entry }) =>
      fixed.has(entry.categoryId ?? "") ? null : entry.id,
    ).map(([id, dues]) => ({
      ...rowFrom(snapshot, id, (dues[0] as EntryDue).entry.name, undefined, dues),
      marked: true as const,
    })),
  );
};

export const carriedBillRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate) => {
  const fixed = fixedIds(snapshot);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const paidInMonth = new Set(
    snapshot.transactions.filter((t) => monthOf(t.date) === month).map((t) => t.id),
  );
  const from = `${addMonths(month, -LONGEST_LATE_MONTHS)}-01`;
  return duesIn(snapshot, from, monthEnd(addMonths(month, 1)), today).flatMap((due): BillRow[] => {
    const payments = due.payments.filter((p) => paidInMonth.has(p.transactionId));
    if (due.kind === "paycheck" || monthOf(due.dueOn) === month || payments.length === 0) return [];
    const marked = !fixed.has(due.entry.categoryId ?? "");
    const id = marked ? due.entryId : (due.entry.categoryId as string);
    const name = marked ? due.entry.name : (names.get(id) ?? id);
    const row = rowFrom(snapshot, id, name, undefined, [{ ...due, payments }]);
    const inItsMonth = (marked ? markedBillRows : billRows)(snapshot, monthOf(due.dueOn), today);
    const own = inItsMonth.find((r) => r.id === id) ?? row;
    const paid = own.paidCents !== null;
    const cents = 0 - sum(payments.map((p) => p.cents));
    return [
      {
        ...row,
        ...(marked ? { marked: true as const } : {}),
        carried: `${due.entryId}@${due.dueOn}`,
        planCents: paid ? cents : 0,
        paidCents: paid ? cents : null,
        coveredCents: cents,
        expectedCents: cents,
        scheduledCents: 0,
        late: own.late,
      },
    ];
  });
};

export const billCardRows = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): BillRow[] =>
  byDate([
    ...billRows(snapshot, month, today),
    ...markedBillRows(snapshot, month, today),
    ...carriedBillRows(snapshot, month, today),
  ]);

export const billsPaid = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): { paidCents: number; totalCents: number } => {
  const rows = billCardRows(snapshot, month, today);
  const paidCents = sum(rows.map((r) => r.coveredCents));
  const left = sum(
    rows.filter((r) => r.paidCents === null).map((r) => r.planCents - r.clearedCents),
  );
  return { paidCents, totalCents: paidCents + left };
};

export const billsLeftCents = (snapshot: Snapshot, month: IsoMonth, today: IsoDate): number => {
  const { paidCents, totalCents } = billsPaid(snapshot, month, today);
  return totalCents - paidCents;
};
