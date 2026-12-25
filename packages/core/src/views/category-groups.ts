import { bySpend, splitBreakdown } from "../budget/breakdown-split.ts";
import { UNCATEGORIZED } from "../budget/spend.ts";
import { monthOf } from "../dates.ts";
import type { Category, Snapshot, Transaction } from "../domain.ts";
import { lastOther } from "../flows/cash-flow.ts";
import { countedTransactions } from "../flows/counted.ts";
import { parentId } from "../splits/index.ts";
import { shownCents, sumCents, totalShownCents, type ViewOptions } from "./rounding.ts";
import { countedLinesByParent } from "./spending.ts";

export type CategoryGroupSection = "spending" | "uncategorized" | "income" | "transfer";

export interface CategoryGroupRow {
  id: string;
  /** What the row adds to its heading, signed like the row. Null when the row is not counted. */
  shownCents: number | null;
  /** The counted amount differs from the row's own: a payback netted off it, or one split line. */
  partial: boolean;
}

export interface CategoryGroup {
  key: string;
  categoryId: string | null;
  name: string;
  section: CategoryGroupSection;
  count: number;
  /** The heading total. Spending is positive and money in is negative, like a day total. */
  cents: number;
  rows: CategoryGroupRow[];
}

type ListedRow = Pick<Transaction, "id" | "date" | "amountCents" | "categoryId" | "splits">;

const UNCATEGORIZED_KEY = "uncategorized";

const SECTIONS: CategoryGroupSection[] = ["spending", "uncategorized", "income", "transfer"];

const SECTION_OF: Record<Category["kind"], CategoryGroupSection> = {
  expense: "spending",
  income: "income",
  transfer: "transfer",
};

interface Draft {
  key: string;
  category: Category | undefined;
  section: CategoryGroupSection;
  rows: { id: string; counted: number | null; own: number }[];
}

const incomeLinesByParent = (
  snapshot: Snapshot,
  categories: Map<string, Category>,
): Map<string, Transaction[]> => {
  const lines = new Map<string, Transaction[]>();
  for (const t of countedTransactions(snapshot)) {
    if (categories.get(t.categoryId ?? "")?.kind !== "income") continue;
    const id = parentId(t.id);
    lines.set(id, [...(lines.get(id) ?? []), t]);
  }
  return lines;
};

const spentOf = (draft: Draft): number[] =>
  draft.rows.flatMap((r) => (r.counted === null ? [] : [-r.counted]));

const finish = (draft: Draft, whole: boolean, heading?: number): CategoryGroup => {
  const spent = spentOf(draft);
  const total = heading ?? totalShownCents(spent, whole);
  return {
    key: draft.key,
    categoryId: draft.category?.id ?? null,
    name: draft.category?.name ?? UNCATEGORIZED,
    section: draft.section,
    count: draft.rows.length,
    cents: total,
    rows: draft.rows.map((r) => ({
      id: r.id,
      shownCents: r.counted === null ? null : 0 - shownCents(-r.counted, whole),
      partial: r.counted !== null && r.counted !== r.own,
    })),
  };
};

// Spending headings are apportioned the way the Breakdown slices are, so each heading equals its
// slice and the headings add up to the spending total. Other sections round once on their own.
const spendingHeadings = (drafts: Draft[], whole: boolean): Map<string, number> => {
  const spending = drafts
    .filter((d) => d.section === "spending" || d.section === "uncategorized")
    .filter((d) => spentOf(d).length > 0)
    .map((d) => ({
      key: d.key,
      id: d.category?.id ?? "",
      name: d.category?.name ?? UNCATEGORIZED,
      cents: sumCents(spentOf(d)),
    }))
    .sort(bySpend);
  const { top, inside } = splitBreakdown(
    spending.map((d) => d.cents),
    whole,
  );
  const shown = [...top, ...inside];
  return new Map(spending.map((d, i) => [d.key, shown[i] ?? 0]));
};

const bySize = (a: CategoryGroup, b: CategoryGroup, other: Map<string, number>): number =>
  SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) ||
  (other.get(a.key) ?? 0) - (other.get(b.key) ?? 0) ||
  (a.section === "income" ? a.cents - b.cents : b.cents - a.cents) ||
  a.name.localeCompare(b.name) ||
  a.key.localeCompare(b.key);

/**
 * The Transactions list grouped by category. A heading total is the exact sum of the counted
 * amounts under it, rounded once, so it equals the Breakdown slice for spending and the Cash flow
 * figure for income. The rows under a heading split that total by largest remainder, so they add
 * up to it. A split row sits under each category it has a line in, with that line's amount.
 * Spending comes largest first with the Other group after it, then Uncategorized, income and
 * transfers. Rows that are not counted, such as transfers, add nothing to a heading.
 */
export const categoryGroupsView = (
  snapshot: Snapshot,
  rows: readonly ListedRow[],
  { whole = true, categoryIds }: ViewOptions & { categoryIds?: readonly string[] | undefined } = {},
): CategoryGroup[] => {
  const wanted = categoryIds?.length ? new Set(categoryIds) : null;
  const inside = (categoryId: string | null) => !wanted || wanted.has(categoryId ?? "");
  const categories = new Map(snapshot.categories.map((c) => [c.id, c]));
  const spending = countedLinesByParent(
    snapshot,
    rows.map((t) => monthOf(t.date)),
  );
  const income = incomeLinesByParent(snapshot, categories);
  const drafts = new Map<string, Draft>();
  const place = (categoryId: string | null, id: string, counted: number | null, own: number) => {
    const category = categories.get(categoryId ?? "");
    const key = category?.id ?? UNCATEGORIZED_KEY;
    const draft = drafts.get(key) ?? {
      key,
      category,
      section: category ? SECTION_OF[category.kind] : "uncategorized",
      rows: [],
    };
    drafts.set(key, draft);
    draft.rows.push({ id, counted, own });
  };
  const newestFirst = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  for (const row of newestFirst) {
    const lines = [...(spending.get(row.id) ?? []), ...(income.get(row.id) ?? [])].filter((l) =>
      inside(l.categoryId),
    );
    if (lines.length === 0) {
      const part = wanted ? row.splits?.find((l) => inside(l.categoryId)) : undefined;
      const own = row.categoryId ?? row.splits?.[0]?.categoryId ?? null;
      place(part ? part.categoryId : own, row.id, null, row.amountCents);
      continue;
    }
    const byCategory = new Map<string, number>();
    for (const line of lines) {
      const key = categories.has(line.categoryId ?? "") ? (line.categoryId ?? "") : "";
      byCategory.set(key, (byCategory.get(key) ?? 0) + line.amountCents);
    }
    for (const [categoryId, counted] of byCategory)
      place(categoryId || null, row.id, counted, row.amountCents);
  }
  const other = new Map(
    [...drafts.values()].map((d) => [d.key, lastOther(d.category?.group ?? "")]),
  );
  const headings = spendingHeadings([...drafts.values()], whole);
  return [...drafts.values()]
    .map((d) => finish(d, whole, headings.get(d.key)))
    .sort((a, b) => bySize(a, b, other));
};
