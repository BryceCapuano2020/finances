import type { BudgetLine, Cents, IsoMonth } from "../domain.ts";
import { mergeBudgetLines } from "./copy-forward.ts";
import { editPlan, monthLines, writtenDown } from "./month-lines.ts";

export type PlanStep =
  | { kind: "set"; month: IsoMonth; categoryId: string; plannedCents: Cents | null }
  | { kind: "merge"; from: string; into: string };

export interface PlanBatch {
  id: string;
  openMonth: IsoMonth;
  writes: IsoMonth[];
  steps: PlanStep[];
  inForce: boolean;
  creates?: string[];
  shownWith?: Record<string, boolean>;
}

export interface FoldedPlan {
  lines: BudgetLine[];
  missing: { batchId: string; categoryId: string } | null;
}

type Sets = Map<IsoMonth, Map<string, Cents | null>>;

const written = (before: BudgetLine[], sets: Sets) =>
  [...sets].reduce((lines, [month, changes]) => {
    const list = [...changes].map(([categoryId, plannedCents]) => ({ categoryId, plannedCents }));
    const own = editPlan(before, month, list).filter((l) => l.month === month);
    return [...lines.filter((l) => l.month !== month), ...own];
  }, before);

const applied = (lines: BudgetLine[], steps: PlanStep[]) => {
  let next = lines;
  let sets: Sets = new Map();
  for (const step of steps) {
    if (step.kind === "set") {
      const month = sets.get(step.month) ?? new Map<string, Cents | null>();
      sets.set(step.month, month.set(step.categoryId, step.plannedCents));
    } else {
      next = mergeBudgetLines(written(next, sets), step.from, step.into);
      sets = new Map();
    }
  }
  return written(next, sets);
};

const categoriesOf = (step: PlanStep) =>
  step.kind === "set" ? [step.categoryId] : [step.from, step.into];

type State = FoldedPlan & { gone: ReadonlySet<string> };

type Flags = (batch: PlanBatch) => boolean;

const step = (state: State, batch: PlanBatch, live: boolean, copy?: BudgetLine[]): State => {
  const gone = live || !batch.creates ? state.gone : new Set([...state.gone, ...batch.creates]);
  const down = copy ?? writtenDown(state.lines, batch.writes, batch.openMonth);
  const stored = new Set(state.lines.map((l) => l.month));
  const added = down.filter((l) => !stored.has(l.month));
  const lines = added.length ? [...state.lines, ...added] : state.lines;
  if (!live) return { ...state, lines, gone };
  const lost = batch.steps.flatMap(categoriesOf).find((id) => gone.has(id));
  if (!lost) return { ...state, lines: applied(lines, batch.steps), gone };
  return { lines, gone, missing: state.missing ?? { batchId: batch.id, categoryId: lost } };
};

const flagsBefore = (batches: PlanBatch[], end: number): Flags => {
  const later = new Map<string, boolean>();
  for (const batch of batches.slice(end).reverse())
    for (const [id, was] of Object.entries(batch.shownWith ?? {})) later.set(id, was);
  return (batch) => later.get(batch.id) ?? batch.inForce;
};

const isMerge = (batch: PlanBatch) => batch.steps.some((s) => s.kind === "merge");

const replayer = (start: BudgetLine[], batches: PlanBatch[]) => {
  const index = new Map(batches.map((b, i) => [b.id, i]));
  const months: IsoMonth[][] = [];
  const states: State[] = [{ lines: start, missing: null, gone: new Set() }];
  const copies: BudgetLine[][] = [];
  const lived: boolean[] = [];

  const copyAt = (i: number, flags: Flags) => {
    if (!months[i]?.length) return [];
    const shownWith = batches[i]?.shownWith ?? {};
    const shownFlags: Flags = (b) => (isMerge(b) ? flags(b) : (shownWith[b.id] ?? flags(b)));
    const from = Object.keys(shownWith).reduce((first, id) => {
      const g = index.get(id) ?? i;
      const batch = batches[g] as PlanBatch;
      return g < first && shownFlags(batch) !== flags(batch) ? g : first;
    }, i);
    let shown = states[from] as State;
    for (let g = from; g < i; g++) {
      const batch = batches[g] as PlanBatch;
      shown = step(shown, batch, shownFlags(batch), copies[g]);
    }
    return (months[i] ?? []).flatMap((month) => monthLines(shown.lines, month));
  };

  const foldAt = (end: number, flags: Flags): State => {
    let from = 0;
    while (from < Math.min(lived.length, end) && lived[from] === flags(batches[from] as PlanBatch))
      from++;
    lived.length = from;
    for (let i = from; i < end; i++) {
      const batch = batches[i] as PlanBatch;
      const copy = batch.shownWith ? copyAt(i, flags) : undefined;
      if (copy) copies[i] = copy;
      lived[i] = flags(batch);
      states[i + 1] = step(states[i] as State, batch, lived[i] as boolean, copy);
    }
    return states[end] as State;
  };

  return { months, foldAt };
};

export const foldPlan = (start: BudgetLine[], batches: PlanBatch[]): FoldedPlan => {
  const { months, foldAt } = replayer(start, batches);
  for (const [i, batch] of batches.entries()) {
    if (!batch.shownWith) continue;
    const stored = foldAt(i, flagsBefore(batches, i)).lines;
    const down = writtenDown(stored, batch.writes, batch.openMonth);
    months[i] = [...new Set(down.map((l) => l.month))];
  }
  const { lines, missing } = foldAt(batches.length, (b) => b.inForce);
  return { lines, missing };
};

const keyed = (lines: BudgetLine[]) =>
  lines
    .map((l) => JSON.stringify([l.month, l.categoryId, l.plannedCents, l.rolloverCents]))
    .sort()
    .join("\n");

export const samePlan = (a: BudgetLine[], b: BudgetLine[]) => keyed(a) === keyed(b);
