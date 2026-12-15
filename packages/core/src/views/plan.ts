import { budgetFor } from "../budget/for-month.ts";
import { countedSpending, UNCATEGORIZED } from "../budget/spend.ts";
import type { Category, IsoMonth, Snapshot, Variability } from "../domain.ts";
import { differenceCents, shownCents, totalShownCents, type ViewOptions } from "./rounding.ts";

export const UNCATEGORIZED_ROW = "uncategorized";

export interface PlanRowView {
  id: string;
  name: string;
  planCents: number;
  rolloverCents: number;
  spentCents: number;
  leftCents: number;
  overCents: number;
  unplanned: boolean;
  editPlanCents: number;
}

export interface PlanSectionView {
  key: SectionKey;
  label: string;
  rows: PlanRowView[];
  plannedCents: number;
  spentCents: number;
  leftCents: number;
}

export interface PlanTop {
  plannedCents: number;
  spentCents: number;
  leftCents: number;
}

export interface PlanView {
  sections: PlanSectionView[];
  top: PlanTop;
}

export interface PlanOptions extends ViewOptions {
  showUnused?: boolean;
  keep?: Set<string>;
}

export type SectionKey = Variability | "unplanned";

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "fixed", label: "Fixed" },
  { key: "flexible", label: "Flexible" },
  { key: "non_monthly", label: "Non-monthly" },
  { key: "unplanned", label: "Unplanned" },
];

interface Exact {
  view: PlanRowView;
  capCents: number;
  spentCents: number;
}

const isBudgeted = (c: Category): boolean => !c.disabled && c.kind === "expense";

export interface PlanRowInput {
  id: string;
  name: string;
  planCents: number;
  rolloverCents: number;
  spentCents: number;
  whole?: boolean;
}

export const planRowView = ({
  id,
  name,
  planCents,
  rolloverCents,
  spentCents,
  whole = true,
}: PlanRowInput): PlanRowView => {
  const cap = planCents + rolloverCents;
  return {
    id,
    name,
    planCents: shownCents(planCents, whole),
    rolloverCents: shownCents(rolloverCents, whole),
    spentCents: shownCents(spentCents, whole),
    leftCents: Math.max(0, differenceCents(cap, spentCents, whole)),
    overCents: Math.max(0, differenceCents(spentCents, cap, whole)),
    unplanned: cap <= 0 && planCents <= 0,
    editPlanCents: planCents,
  };
};

const exactRow = (
  id: string,
  name: string,
  planCents: number,
  rolloverCents: number,
  spentCents: number,
  whole: boolean,
): Exact => ({
  capCents: planCents + rolloverCents,
  spentCents,
  view: planRowView({ id, name, planCents, rolloverCents, spentCents, whole }),
});

export const planView = (
  snapshot: Snapshot,
  month: IsoMonth,
  { whole = true, showUnused = true, keep }: PlanOptions = {},
): PlanView => {
  const counted = countedSpending(snapshot, month, true);
  const known = new Set(snapshot.categories.map((c) => c.id));
  const spent = new Map<string, number>();
  for (const t of counted) {
    const id = known.has(t.categoryId ?? "") ? (t.categoryId ?? "") : UNCATEGORIZED_ROW;
    spent.set(id, (spent.get(id) ?? 0) - t.amountCents);
  }
  const lines = new Map(budgetFor(snapshot, month).map((l) => [l.categoryId, l]));
  const off = new Set(snapshot.budgetSettings?.offCategoryIds);
  const planned = lines.size > 0;
  const sectionOf = (c: Category): Variability =>
    c.variability === "fixed" && planned && !lines.has(c.id) && (spent.get(c.id) ?? 0) > 0
      ? "flexible"
      : (c.variability ?? "flexible");
  const exactRows = new Map<SectionKey, Exact[]>();
  const put = (key: SectionKey, row: Exact) =>
    exactRows.set(key, [...(exactRows.get(key) ?? []), row]);
  for (const c of snapshot.categories.filter((cat) => isBudgeted(cat) && !off.has(cat.id))) {
    const line = lines.get(c.id);
    const row = exactRow(
      c.id,
      c.name,
      line?.plannedCents ?? 0,
      line?.rolloverCents ?? 0,
      spent.get(c.id) ?? 0,
      whole,
    );
    const used = row.capCents + row.spentCents !== 0;
    const key = sectionOf(c);
    const loose = key !== "fixed" && row.view.editPlanCents <= 0 && row.spentCents !== 0;
    if (showUnused || keep?.has(c.id) || used) put(loose ? "unplanned" : key, row);
  }
  const lost = spent.get(UNCATEGORIZED_ROW) ?? 0;
  if (lost !== 0) put("unplanned", exactRow(UNCATEGORIZED_ROW, UNCATEGORIZED, 0, 0, lost, whole));

  const sections = SECTIONS.flatMap(({ key, label }): PlanSectionView[] => {
    const rows = exactRows.get(key) ?? [];
    if (rows.length === 0) return [];
    const cap = rows.map((r) => r.capCents);
    const out = rows.map((r) => r.spentCents);
    return [
      {
        key,
        label,
        rows: rows.map((r) => r.view),
        plannedCents: totalShownCents(cap, whole),
        spentCents: totalShownCents(out, whole),
        leftCents: differenceCents(
          cap.reduce((a, b) => a + b, 0),
          out.reduce((a, b) => a + b, 0),
          whole,
        ),
      },
    ];
  });
  const all = [...exactRows.values()].flat();
  const planned$ = all.reduce((t, r) => t + r.capCents, 0);
  const spent$ = all.reduce((t, r) => t + r.spentCents, 0);
  return {
    sections,
    top: {
      plannedCents: shownCents(planned$, whole),
      spentCents: shownCents(spent$, whole),
      leftCents: differenceCents(planned$, spent$, whole),
    },
  };
};
