import { describe, expect, it } from "vitest";
import { addMonths } from "../dates.ts";
import type { BudgetLine, IsoMonth } from "../domain.ts";
import { foldPlan, type PlanBatch, type PlanStep, samePlan } from "./plan-fold.ts";

type Amounts = { planned: number; rollover: number };
type Plan = Map<IsoMonth, Map<string, Amounts>>;
type SetStep = Extract<PlanStep, { kind: "set" }>;

const toPlan = (lines: BudgetLine[]): Plan => {
  const plan: Plan = new Map();
  for (const l of lines) {
    if (!plan.has(l.month)) plan.set(l.month, new Map());
    plan.get(l.month)!.set(l.categoryId, { planned: l.plannedCents, rollover: l.rolloverCents });
  }
  return plan;
};
const toLines = (plan: Plan): BudgetLine[] =>
  [...plan].flatMap(([month, cats]) =>
    [...cats].map(([categoryId, a]) => ({
      month,
      categoryId,
      plannedCents: a.planned,
      rolloverCents: a.rollover,
    })),
  );
const text = (lines: BudgetLine[]) =>
  lines
    .map((l) => `${l.month} ${l.categoryId} ${l.plannedCents}+${l.rolloverCents}`)
    .sort()
    .join("\n");
const sourceOf = (plan: Plan, month: IsoMonth) =>
  [...plan.keys()]
    .filter((m) => m < month)
    .sort()
    .at(-1);

const carried = (lines: Map<string, Amounts>) =>
  new Map([...lines].map(([c, a]) => [c, { planned: a.planned, rollover: 0 }]));

const override = (off: Set<string>, shownWith: Record<string, boolean>) => {
  const then = new Set(off);
  for (const [id, was] of Object.entries(shownWith))
    if (was) then.delete(id);
    else then.add(id);
  return then;
};

const writeDowns = (seen: Plan, writes: IsoMonth[], open: IsoMonth): Plan => {
  const months = new Set(writes);
  const first = [...seen.keys()].sort()[0];
  for (let m = first; m !== undefined && m <= open; m = addMonths(m, 1)) {
    const source = sourceOf(seen, m);
    if (source && writes.some((w) => source <= w && w < m)) months.add(m);
  }
  const copies: Plan = new Map();
  for (const m of months) {
    const source = sourceOf(seen, m);
    if (seen.has(m) || !source) continue;
    copies.set(m, carried(seen.get(source)!));
  }
  return copies;
};

const names = (s: PlanStep) => (s.kind === "set" ? [s.categoryId] : [s.from, s.into]);
const lacking = (batches: PlanBatch[], index: number, off: Set<string>) =>
  batches[index]!.steps.flatMap(names).find((c) =>
    batches.slice(0, index).some((b) => off.has(b.id) && b.creates?.includes(c)),
  );

const setMonth = (plan: Plan, before: Plan, month: IsoMonth, steps: SetStep[]) => {
  const lines = new Map(before.get(month));
  const cleared: [string, Amounts][] = [];
  for (const s of steps) {
    const old = lines.get(s.categoryId);
    if (s.plannedCents !== null)
      lines.set(s.categoryId, { planned: s.plannedCents, rollover: old?.rollover ?? 0 });
    else if (old) {
      cleared.push([s.categoryId, old]);
      lines.delete(s.categoryId);
    }
  }
  if (!lines.size && sourceOf(before, month))
    for (const [c] of cleared.slice(0, 1)) lines.set(c, { planned: 0, rollover: 0 });
  if (lines.size) plan.set(month, lines);
  else plan.delete(month);
};

const apply = (plan: Plan, steps: PlanStep[]) => {
  const sets = steps.filter((s): s is SetStep => s.kind === "set");
  const before = new Map(plan);
  for (const month of new Set(sets.map((s) => s.month)))
    setMonth(
      plan,
      before,
      month,
      sets.filter((s) => s.month === month),
    );
  for (const s of steps) {
    if (s.kind !== "merge") continue;
    for (const lines of plan.values()) {
      const from = lines.get(s.from);
      if (!from) continue;
      const into = lines.get(s.into) ?? { planned: 0, rollover: 0 };
      lines.set(s.into, {
        planned: into.planned + from.planned,
        rollover: into.rollover + from.rollover,
      });
      lines.delete(s.from);
    }
  }
};

const judge = (start: BudgetLine[], batches: PlanBatch[]) => {
  const memo = new Map<string, Plan>();
  const offAt = (count: number) => {
    let off = new Set(batches.filter((b) => !b.inForce).map((b) => b.id));
    for (const b of batches.slice(count).reverse()) off = override(off, b.shownWith ?? {});
    return off;
  };
  const after = (count: number, off: Set<string>): Plan => {
    if (count === 0) return toPlan(start);
    const key = `${count}|${[...off].sort().join()}`;
    const known = memo.get(key);
    if (known) return known;
    const b = batches[count - 1]!;
    const plan: Plan = new Map([...after(count - 1, off)].map(([m, l]) => [m, new Map(l)]));
    const before = after(count - 1, off);
    let copies = writeDowns(before, b.writes, b.openMonth);
    if (b.shownWith) {
      const stored = after(count - 1, offAt(count - 1));
      const sets = Object.entries(b.shownWith).filter(
        ([id]) => !batches.find((x) => x.id === id)!.steps.some((s) => s.kind === "merge"),
      );
      const shown = after(count - 1, override(off, Object.fromEntries(sets)));
      copies = new Map();
      for (const m of writeDowns(stored, b.writes, b.openMonth).keys()) {
        const source = shown.has(m) ? m : sourceOf(shown, m);
        if (source) copies.set(m, carried(shown.get(source)!));
      }
    }
    for (const [m, l] of copies) if (!plan.has(m)) plan.set(m, l);
    if (!off.has(b.id) && !lacking(batches, count - 1, off)) apply(plan, b.steps);
    memo.set(key, plan);
    return plan;
  };
  const off = new Set(batches.filter((b) => !b.inForce).map((b) => b.id));
  const index = batches.findIndex((b, i) => !off.has(b.id) && lacking(batches, i, off));
  return {
    lines: toLines(after(batches.length, off)),
    missing:
      index < 0 ? null : { batchId: batches[index]!.id, categoryId: lacking(batches, index, off)! },
  };
};

const month = (n: number) => addMonths("2031-01", n);
const line = (
  m: number,
  categoryId: string,
  plannedCents: number,
  rolloverCents = 0,
): BudgetLine => ({ month: month(m), categoryId, plannedCents, rolloverCents });
const set = (m: number, categoryId: string, plannedCents: number | null): SetStep => ({
  kind: "set",
  month: month(m),
  categoryId,
  plannedCents,
});
const merge = (from: string, into: string): PlanStep => ({ kind: "merge", from, into });
const edit = (
  id: string,
  open: number,
  steps: PlanStep[],
  extra: Partial<PlanBatch> = {},
): PlanBatch => ({
  id,
  openMonth: month(open),
  steps,
  inForce: true,
  writes: [...new Set(steps.flatMap((s) => (s.kind === "set" ? [s.month] : [])))].sort(),
  ...extra,
});

const check = (start: BudgetLine[], batches: PlanBatch[], expected: BudgetLine[]) => {
  expect(text(judge(start, batches).lines)).toBe(text(expected));
  expect(text(foldPlan(start, batches).lines)).toBe(text(expected));
};

describe("foldPlan rules", () => {
  const start = [line(0, "a", 100, 7)];
  it("writes down a month that follows", () => {
    check(
      start,
      [edit("s", 2, [set(0, "a", 200)])],
      [line(0, "a", 200, 7), line(1, "a", 100), line(2, "a", 100)],
    );
  });
  it("takes an undone merge out of a month written down after it", () => {
    const two = [line(0, "a", 100), line(0, "b", 50)];
    check(
      two,
      [edit("m", 0, [merge("a", "b")], { inForce: false }), edit("s", 0, [set(1, "c", 5)])],
      [...two, line(1, "a", 100), line(1, "b", 50), line(1, "c", 5)],
    );
  });
  it("takes an undone set out of a month a later edit copied", () => {
    check(
      start,
      [edit("s", 0, [set(0, "a", 200)], { inForce: false }), edit("t", 0, [set(1, "b", 5)])],
      [line(0, "a", 100, 7), line(1, "a", 100), line(1, "b", 5)],
    );
  });
  it("keeps what was shown in an undo's own copy", () => {
    const undo = edit("u", 1, [], { writes: [month(0)], shownWith: { s: true } });
    check(
      start,
      [edit("s", 0, [set(0, "a", 200)], { inForce: false }), undo],
      [line(0, "a", 100, 7), line(1, "a", 200)],
    );
  });
  it("applies a redone merge at the time of the redo", () => {
    const two = [line(0, "a", 100), line(0, "b", 50)];
    check(
      two,
      [
        edit("m", 0, [merge("a", "b")], { inForce: false }),
        edit("s", 0, [set(0, "a", 300)]),
        edit("r", 0, [merge("a", "b")]),
      ],
      [line(0, "b", 350)],
    );
  });
});

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const run = (seed: number) => {
  const next = random(seed);
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(list: T[]) => list[int(list.length)]!;
  const cents = () => (next() < 0.15 ? 0 : (1 + int(50)) * 100);
  let open = int(3);
  let start: BudgetLine[] = [];
  let batches: PlanBatch[] = [];
  let redone = new Set<string>();
  let serial = 0;
  const restart = () => {
    batches = [];
    redone = new Set();
    const months = new Set([int(3)]);
    for (let m = 0; m <= open + 1; m++) if (next() < 0.3) months.add(m);
    start = [...months].flatMap((m) => {
      const cats = ["a", "b", "c"].filter(() => next() < 0.6);
      return (cats.length ? cats : ["a"]).map((c) =>
        line(m, c, cents(), next() < 0.3 ? int(900) - 300 : 0),
      );
    });
  };
  const categories = () => {
    const live = new Set(["a", "b", "c", "d"]);
    for (const b of batches) {
      if (!b.inForce) continue;
      for (const c of b.creates ?? []) live.add(c);
      for (const s of b.steps) if (s.kind === "merge") live.delete(s.from);
    }
    return [...live];
  };
  const someSet = (): SetStep => {
    const m = int(open + 3);
    const stored = judge(start, batches).lines;
    const source = stored
      .map((l) => l.month)
      .filter((x) => x <= month(m))
      .sort()
      .at(-1);
    const shown = stored.filter((l) => l.month === source && categories().includes(l.categoryId));
    if (shown.length && next() < 0.35) return set(m, pick(shown).categoryId, null);
    return set(m, pick(categories()), next() < 0.08 ? null : cents());
  };
  const someSets = (count: number) => [
    ...new Map(
      Array.from({ length: count }, someSet).map((s) => [`${s.month} ${s.categoryId}`, s]),
    ).values(),
  ];
  const act = () => {
    const id = `x${serial++}`;
    const roll = next();
    const live = categories();
    const done = batches.filter((b) => b.inForce && !b.shownWith);
    const merges = (b: PlanBatch) => b.steps.filter((s) => s.kind === "merge");
    const undone = batches.filter(
      (b) =>
        !b.inForce &&
        !redone.has(b.id) &&
        merges(b).every(
          (s) => s.kind === "merge" && live.includes(s.from) && live.includes(s.into),
        ),
    );
    if (roll < 0.1 && live.length > 1) {
      const from = pick(live);
      batches.push(edit(id, open, [merge(from, pick(live.filter((c) => c !== from)))]));
    } else if (roll < 0.18) {
      const name = `n${serial}`;
      batches.push(
        edit(id, open, next() < 0.5 ? [set(int(open + 2), name, cents())] : [], {
          creates: [name],
        }),
      );
    } else if (roll < 0.42 && done.length) {
      const targets = new Set([pick(done)]);
      while (next() < 0.25 && targets.size < Math.min(3, done.length)) targets.add(pick(done));
      const writes = [...new Set([...targets].flatMap((b) => b.writes))].sort();
      const shownWith = Object.fromEntries([...targets].map((b) => [b.id, true]));
      for (const b of targets) b.inForce = false;
      batches.push(edit(id, open, [], { writes, shownWith }));
    } else if (roll < 0.57 && undone.length) {
      const target = pick(undone);
      if (merges(target).length) {
        redone.add(target.id);
        batches.push(edit(id, open, target.steps));
      } else {
        target.inForce = true;
        batches.push(
          edit(id, open, [], { writes: target.writes, shownWith: { [target.id]: false } }),
        );
      }
    } else batches.push(edit(id, open, someSets(next() < 0.7 ? 1 : 2 + int(3))));
  };
  restart();
  const length = 3 + int(8);
  for (let i = 0; i < length; i++) {
    if (open < 6 && next() < 0.35) open += 1 + int(2);
    if (next() < 0.03) restart();
    act();
    const want = judge(start, batches);
    const got = foldPlan(start, batches);
    const same = samePlan(got.lines, want.lines) && text(got.lines) === text(want.lines);
    if (!same || JSON.stringify(got.missing) !== JSON.stringify(want.missing))
      return { seed, start, batches: structuredClone(batches), want, got };
  }
  return null;
};

describe("foldPlan against an independent judge", () => {
  it("agrees on random histories", { timeout: 30_000 }, () => {
    const failures: NonNullable<ReturnType<typeof run>>[] = [];
    for (let seed = 1; seed <= 1500; seed++) {
      const failure = run(seed);
      if (failure) failures.push(failure);
    }
    const size = (f: (typeof failures)[number]) =>
      f.batches.length * 100 + f.start.length + JSON.stringify(f.batches).length / 100;
    const smallest = failures.sort((a, b) => size(a) - size(b))[0];
    expect(
      smallest && {
        failing: failures.length,
        seed: smallest.seed,
        start: text(smallest.start),
        batches: smallest.batches.map((b) => JSON.stringify(b)),
        judge: text(smallest.want.lines),
        fold: text(smallest.got.lines),
        missing: [smallest.want.missing, smallest.got.missing],
      },
    ).toBeUndefined();
  });
});
