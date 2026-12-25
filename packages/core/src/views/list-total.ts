import type { Cents, Snapshot, Transaction } from "../domain.ts";
import { moneyInByParent } from "../flows/counted.ts";
import { categoryGroupsView } from "./category-groups.ts";
import { shownCents, sumCents, type ViewOptions } from "./rounding.ts";
import { dayTotals } from "./spending.ts";

export interface ListTotal {
  label: "spent" | "received";
  cents: Cents;
}

export interface ListScope {
  categoryIds?: readonly string[] | undefined;
  direction?: "in" | "out" | undefined;
  grouped?: boolean;
}

type Row = Pick<Transaction, "id" | "date" | "amountCents" | "categoryId" | "splits">;

const moneyIn = (
  snapshot: Snapshot,
  rows: readonly Row[],
  categoryIds: ListScope["categoryIds"],
  whole: boolean,
): Cents[] => {
  const lines = moneyInByParent(snapshot);
  const wanted = categoryIds?.length ? new Set(categoryIds) : null;
  return rows.flatMap((row) => {
    const counted = (lines.get(row.id) ?? []).filter(
      (l) => !wanted || wanted.has(l.categoryId ?? ""),
    );
    return counted.length ? [-shownCents(sumCents(counted.map((l) => l.amountCents)), whole)] : [];
  });
};

const headings = (
  snapshot: Snapshot,
  rows: readonly Row[],
  categoryIds: ListScope["categoryIds"],
  whole: boolean,
): Cents[] =>
  categoryGroupsView(snapshot, rows, { whole, categoryIds }).flatMap((g) =>
    (g.section === "spending" || g.section === "uncategorized") &&
    g.rows.some((r) => r.shownCents !== null)
      ? [g.cents]
      : [],
  );

export const listTotal = (
  snapshot: Snapshot,
  rows: readonly Row[],
  { categoryIds, direction, grouped }: ListScope,
  { whole = true }: ViewOptions = {},
): ListTotal | null => {
  const received =
    direction === "in" || (rows.length > 0 && rows.every((row) => row.amountCents > 0));
  const parts = received
    ? moneyIn(snapshot, rows, categoryIds, whole)
    : grouped
      ? headings(snapshot, rows, categoryIds, whole)
      : [...dayTotals(snapshot, rows, { whole, categoryIds }).totals.values()];
  return parts.length ? { label: received ? "received" : "spent", cents: sumCents(parts) } : null;
};

export interface CategoryPart {
  categoryId: string | null | undefined;
  cents: Cents;
}

export const asPart = <T extends Pick<Transaction, "amountCents" | "categoryId" | "splits">>(
  tx: T,
  part: CategoryPart,
): T => {
  const { splits: _, ...whole } = tx;
  return part.categoryId === undefined
    ? { ...tx, amountCents: part.cents }
    : ({ ...whole, amountCents: part.cents, categoryId: part.categoryId } as T);
};

export const categoryParts = (
  snapshot: Snapshot,
  rows: readonly Row[],
  categoryIds: readonly string[] = [],
): Map<string, CategoryPart> => {
  const wanted = new Set(categoryIds);
  const parts = new Map<string, CategoryPart>();
  if (wanted.size === 0) return parts;
  const splitRows = rows.filter((row) => row.splits?.length);
  const counted = dayTotals(snapshot, splitRows, { whole: false, categoryIds }).rows;
  for (const row of splitRows) {
    const inside = (row.splits ?? []).filter((l) => wanted.has(l.categoryId ?? ""));
    if (inside.length === 0 || inside.length === row.splits?.length) continue;
    parts.set(row.id, {
      categoryId: inside.length === 1 ? inside[0]?.categoryId : undefined,
      cents: counted.get(row.id) ?? sumCents(inside.map((l) => l.amountCents)),
    });
  }
  return parts;
};
