import { rangeAverages } from "../budget/figures.ts";
import { spendingRowsIn } from "../budget/spend.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import { UNCATEGORIZED } from "../flows/cash-flow.ts";

const MIN_CHANGE_CENTS = 1000;
const MIN_CHANGE_SHARE = 0.05;
const HISTORY_MONTHS = 12;

export type ChangeTone = "over" | "under" | null;

export const changeTone = (cents: number, usual: number | null): ChangeTone => {
  if (usual === null) return null;
  const change = cents - usual;
  if (Math.abs(change) < Math.max(MIN_CHANGE_CENTS, usual * MIN_CHANGE_SHARE)) return null;
  return change > 0 ? "over" : "under";
};

export const historyStart = (today: IsoDate): IsoDate =>
  `${addMonths(monthOf(today), -HISTORY_MONTHS)}-01`;

export interface CategoryUsual {
  categoryId: string;
  spentCents: number;
  usualCents: number | null;
  driftCents: number | null;
  tone: ChangeTone;
}

export const usualByCategory = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  today: IsoDate,
): CategoryUsual[] => {
  const spent = new Map<string, number>();
  for (const t of spendingRowsIn(snapshot, from, to)) {
    const id = snapshot.categories.some((c) => c.id === t.categoryId)
      ? (t.categoryId ?? UNCATEGORIZED)
      : UNCATEGORIZED;
    spent.set(id, (spent.get(id) ?? 0) - t.amountCents);
  }
  const open = today >= from && today < to;
  const usual = new Map(
    [...rangeAverages(snapshot, from, to, open ? today : to)]
      .filter(([, a]) => a.toDateCents > 0)
      .map(([id, a]) => [id, a.toDateCents]),
  );
  const ids = new Set([...spent.keys(), ...usual.keys()]);
  return [...ids]
    .map((categoryId) => {
      const spentCents = spent.get(categoryId) ?? 0;
      const usualCents = usual.get(categoryId) ?? null;
      return {
        categoryId,
        spentCents,
        usualCents,
        driftCents: usualCents === null ? null : spentCents - usualCents,
        tone: changeTone(spentCents, usualCents),
      };
    })
    .sort((a, b) => b.spentCents - a.spentCents || a.categoryId.localeCompare(b.categoryId));
};
