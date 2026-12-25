import {
  type CategoryGroup,
  categoryGroupsView,
  type Snapshot,
  type Transaction,
  type ViewOptions,
} from "@finances/core";

export interface CategorySection<T = Transaction> {
  group: CategoryGroup;
  items: T[];
  /** What each row adds to the heading, and which rows show a net instead of their own amount. */
  shown: ReadonlyMap<string, number>;
  partial: ReadonlySet<string>;
}

/** The listed rows under their category headings. Every figure comes from core. */
export const categorySections = <T extends Transaction>(
  snapshot: Snapshot,
  rows: T[],
  options: ViewOptions & { categoryIds?: readonly string[] | undefined },
): CategorySection<T>[] => {
  const byId = new Map(rows.map((t) => [t.id, t]));
  return categoryGroupsView(snapshot, rows, options).map((group) => {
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
