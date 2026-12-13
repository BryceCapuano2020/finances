import { categoryNormals } from "../budget/normals.ts";
import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";

const daysIn = (month: string): number => Number(monthEnd(month).slice(8, 10));

export interface UsualOptions {
  today?: IsoDate | undefined;
  projected: boolean;
}

export const usualByCategory = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
  actual: Map<string, number>,
  { today, projected }: UsualOptions,
): Map<string, number> => {
  const usual = new Map<string, number>();
  const fixed = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) {
    const open = today !== undefined && monthOf(today) === m && today < monthEnd(m);
    const share = open ? Number(today?.slice(8, 10)) / daysIn(m) : 1;
    for (const n of categoryNormals(snapshot, m)) {
      if (n.normalCents <= 0) continue;
      const part = fixed.has(n.categoryId)
        ? open && !projected && (actual.get(n.categoryId) ?? 0) <= 0
          ? 0
          : n.normalCents
        : Math.round(n.normalCents * share);
      usual.set(n.categoryId, (usual.get(n.categoryId) ?? 0) + part);
    }
  }
  return usual;
};
