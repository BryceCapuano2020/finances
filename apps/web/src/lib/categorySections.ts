import { type CategoryGroup, categoryGroupsView } from "@finances/core";
import { viewOptions } from "./format.ts";
import { coreSnapshot, type Snapshot, type Transaction } from "./merchant.ts";

export interface CategorySection {
  group: CategoryGroup;
  items: Transaction[];
  /** What each row adds to the heading, and which rows show a net instead of their own amount. */
  shown: ReadonlyMap<string, number>;
  partial: ReadonlySet<string>;
}

/** The listed rows under their category headings. Every figure comes from core. */
export const categorySections = (snapshot: Snapshot, rows: Transaction[]): CategorySection[] => {
  const byId = new Map(rows.map((t) => [t.id, t]));
  return categoryGroupsView(coreSnapshot(snapshot), rows, viewOptions()).map((group) => {
    const items = group.rows.flatMap((r) => byId.get(r.id) ?? []);
    const shown = new Map(
      group.rows.flatMap((r) => (r.shownCents === null ? [] : [[r.id, r.shownCents] as const])),
    );
    const partial = new Set(
      group.rows.filter((r) => r.partial && !byId.get(r.id)?.splits).map((r) => r.id),
    );
    return { group, items, shown, partial };
  });
};
