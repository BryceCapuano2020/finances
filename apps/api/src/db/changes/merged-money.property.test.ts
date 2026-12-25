import { addMonths, setPlan } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeCategory } from "../../../test/builders.ts";
import { CATEGORIES, seeded, setup } from "../../../test/plan.ts";
import { d1Ledger } from "../ledger.ts";

const MONTHS = ["2026-10", "2026-11", "2026-12", "2027-01"];
const SEEDS = 200;

type Intent =
  | { kind: "set"; month: string; category: string; cents: number | null }
  | { kind: "merge"; from: string; into: string }
  | { kind: "category"; category: string };

interface Change {
  id: string;
  intents: Intent[];
  live: boolean;
  open: boolean;
  bulk: boolean;
}

interface Op {
  before: string;
  how: "right" | "wrong" | "refused" | "unsure";
  bulk: boolean;
  skipped: number;
  group: boolean;
}

const replay = (changes: Change[]) => {
  const plan = new Map(MONTHS.map((m) => [m, new Map<string, number>()]));
  const names = new Set<string>(CATEGORIES);
  for (const month of MONTHS) for (const id of CATEGORIES) plan.get(month)?.set(id, 1_000);
  for (const i of changes.filter((c) => c.live).flatMap((c) => c.intents)) {
    if (i.kind === "category") names.add(i.category);
    else if (i.kind === "set") {
      if (!names.has(i.category)) return null;
      if (i.cents === null) plan.get(i.month)?.delete(i.category);
      else plan.get(i.month)?.set(i.category, i.cents);
    } else {
      if (!names.has(i.from) || !names.has(i.into)) return null;
      for (const lines of plan.values()) {
        const moved = lines.get(i.from);
        if (moved === undefined) continue;
        lines.set(i.into, (lines.get(i.into) ?? 0) + moved);
        lines.delete(i.from);
      }
      names.delete(i.from);
    }
  }
  return MONTHS.map((m) =>
    JSON.stringify([...(plan.get(m) ?? [])].filter(([, cents]) => cents !== 0).sort()),
  );
};

const world = async () => {
  const t = await setup("2027-01-15");
  for (const month of MONTHS) for (const id of CATEGORIES) await t.set(id, 1_000, month);
  const all = async <T>(sql: string) => (await t.db.prepare(sql).all<T>()).results;
  const state = async () =>
    JSON.stringify([
      await all(
        "SELECT month, category_id, planned_cents, rollover_cents FROM budget_lines WHERE planned_cents <> 0 OR rollover_cents <> 0 ORDER BY 1, 2",
      ),
      await all("SELECT id FROM categories ORDER BY id"),
    ]);
  const byCategory = async () => {
    const rows = await all<{ month: string; category: string; cents: number }>(
      "SELECT month, category_id AS category, planned_cents AS cents FROM budget_lines WHERE planned_cents <> 0",
    );
    return MONTHS.map((m) =>
      JSON.stringify(
        rows
          .filter((r) => r.month === m)
          .map((r) => [r.category, r.cents])
          .sort(),
      ),
    );
  };
  const categories = async () =>
    (await all<{ id: string }>("SELECT id FROM categories ORDER BY id"))
      .map((r) => r.id)
      .filter((c) => !c.startsWith("manual:security"));
  const amounts = async (month: string) =>
    all<{ category: string; cents: number }>(
      `SELECT category_id AS category, planned_cents AS cents FROM budget_lines WHERE month = '${month}'`,
    );
  return { ...t, state, byCategory, categories, amounts };
};

type World = Awaited<ReturnType<typeof world>>;

type Line = { month: string; category_id: string; planned_cents: number };

const byTheRedoRule = (after: string, was: string, before: string, merged: Set<string>) => {
  const [now, then, first] = [after, was, before].map((s) => (JSON.parse(s) as [Line[]])[0]);
  const categories = new Set([...(now ?? []), ...(first ?? [])].map((l) => l.category_id));
  const held = (lines: Line[] = [], month = "", ids: string[] = []) =>
    lines
      .filter((l) => l.month === month && ids.includes(l.category_id))
      .reduce((sum, l) => sum + l.planned_cents, 0);
  const groups = [[...merged], ...[...categories].filter((c) => !merged.has(c)).map((c) => [c])];
  return MONTHS.every((month) =>
    groups.every((ids) => {
      const cents = held(now, month, ids);
      return cents === held(then, month, ids) || cents === held(first, month, ids);
    }),
  );
};

const run = async (seed: number) => {
  const t = await world();
  const pick = seeded(seed);
  const changes: Change[] = [];
  const ops: Op[] = [];

  const written = async (act: () => Promise<unknown>, intents: () => Intent[], bulk = false) => {
    const before = await t.latest();
    await act();
    const id = await t.latest();
    if (id !== before) changes.push({ id, intents: intents(), live: true, open: true, bulk });
  };

  const edit = async () => {
    const own = await t.categories();
    const one = () => own[pick(own.length)] ?? "";
    const month = MONTHS[pick(MONTHS.length)] ?? "";
    const cents = 100 * (1 + pick(50));
    const set = (category: string, value: number | null): Intent => ({
      kind: "set",
      month,
      category,
      cents: value,
    });
    const choice = pick(7);
    if (choice <= 1) {
      const [from, into] = [one(), one()];
      await written(
        () => t.store.mergeCategory(from, into),
        () => [{ kind: "merge", from, into }],
        true,
      );
    } else if (choice === 2) {
      const category = one();
      await written(
        () => t.store.setBudgetLine(month, category, cents),
        () => [set(category, cents)],
      );
    } else if (choice === 3) {
      const category = one();
      await written(
        () => t.store.deleteBudgetLine(month, category),
        () => [set(category, null)],
      );
    } else if (choice === 4) {
      const { id: _, ...input } = makeCategory({ name: `New ${pick(1_000_000)}` });
      let category = "";
      await written(
        async () => {
          category = (await t.store.createCategory(input)).id;
        },
        () => [{ kind: "category", category }],
      );
      await written(
        () => t.store.setBudgetLine(month, category, cents),
        () => [set(category, cents)],
      );
    } else {
      const lines = (await t.amounts(addMonths(month, -1))).map((l) => ({
        category: l.category,
        planned_cents: l.cents,
      }));
      if (!lines.length) return;
      const had = new Map((await t.amounts(month)).map((l) => [l.category, l.cents]));
      const next = new Map(lines.map((l) => [l.category, l.planned_cents]));
      await written(
        () => t.store.run(setPlan, { month, lines }),
        () =>
          [...next.keys()]
            .filter((c) => had.get(c) !== next.get(c))
            .map((category) => set(category, next.get(category) ?? null)),
        true,
      );
    }
  };

  for (let step = 2 + pick(4); step > 0; step -= 1) await edit();

  const judge = async () => {
    const expected = replay(changes);
    if (!expected) return "unsure";
    return JSON.stringify(expected) === JSON.stringify(await t.byCategory()) ? "right" : "wrong";
  };
  const refused = new Set<string>();
  for (let step = 0; step < 12; step += 1) {
    const open = changes.filter((c) => c.open && !refused.has(c.id));
    if (!open.length) break;
    const chosen = pick(4) ? [open[pick(open.length)] as Change] : open.filter(() => pick(2) === 0);
    if (!chosen.length) continue;
    const before = await t.state();
    const ids = chosen.map((c) => c.id);
    const flags = { bulk: chosen.some((c) => c.bulk), group: ids.length > 1 };
    const outcome =
      ids.length === 1
        ? await t.store.undoChange(ids[0] ?? "", false)
        : await t.store.undoGroup(ids);
    if (outcome.kind !== "done") {
      expect({ seed, state: await t.state() }).toEqual({ seed, state: before });
      for (const id of ids) refused.add(id);
      ops.push({ before, how: "refused", skipped: 0, ...flags });
      continue;
    }
    refused.clear();
    const marked = await t.db
      .prepare(
        "SELECT id FROM change_batches WHERE undone_by IS NOT NULL AND id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>();
    const undone = chosen.filter((c) => marked.results.some((m) => m.id === c.id));
    for (const c of undone) Object.assign(c, { live: false, open: false });
    const how = await judge();
    const skipped = outcome.skipped.filter((r) => r.entityId.includes("|")).length;
    ops.push({ before, how, skipped, ...flags });
    if (how !== "right") break;
    if (pick(6) === 0) {
      const was = await t.state();
      const undid = await t.state();
      const redo = await t.store.undoChange(outcome.batch.id, false);
      if (redo.kind !== "done") {
        ops.push({ before: was, how: "refused", skipped: 0, ...flags });
        continue;
      }
      for (const c of undone) Object.assign(c, { live: true, open: true });
      const again = redo.skipped.length + outcome.skipped.length;
      const merged = new Set(
        chosen
          .flatMap((c) => c.intents)
          .flatMap((i) => (i.kind === "merge" ? [i.from, i.into] : [])),
      );
      const after = await t.state();
      const same = after === before;
      const kept = merged.size > 0 && again > 0 && byTheRedoRule(after, was, before, merged);
      ops.push({ before: was, how: same || kept ? "right" : "wrong", skipped: again, ...flags });
      if (!same) break;
      if (pick(2) === 0) {
        const again = await t.store.undoChange(redo.batch.id, false);
        if (again.kind !== "done") {
          ops.push({ before: after, how: "refused", skipped: 0, ...flags });
          continue;
        }
        for (const c of undone) Object.assign(c, { live: false, open: false });
        const back = (await t.state()) === undid;
        ops.push({ before: after, how: back ? "right" : "wrong", skipped: 0, ...flags });
        if (!back) break;
      }
    }
  }
  return ops;
};

describe("undoing plan changes one by one and in groups", () => {
  it("writes only a right result, else nothing", { timeout: 3_600_000 }, async () => {
    const results: Op[][] = [];
    for (let seed = 1; seed <= SEEDS; seed += 1) results.push(await run(seed));
    const wrong = results.flatMap((ops, i) => (ops.some((o) => o.how === "wrong") ? [i + 1] : []));
    expect(wrong).toEqual([]);
  });
});

const refusals: [string, string, (t: World) => Promise<string[]>][] = [
  [
    "a cleared amount after its merge was undone",
    "Redo the merge of rent first",
    async (t) => {
      await t.store.mergeCategory("rent", "food");
      const merge = await t.latest();
      const later = await t.set("food", null, "2026-12");
      await t.store.undoChange(merge, false);
      return [later];
    },
  ],
  [
    "a copied month after its merge was undone",
    "Redo the merge of rent first",
    async (t) => {
      await t.store.mergeCategory("rent", "fun");
      const merge = await t.latest();
      await t.store.run(setPlan, {
        month: "2026-12",
        lines: [{ category: "fun", planned_cents: 700 }],
      });
      const later = await t.latest();
      await t.store.undoChange(merge, false);
      return [later];
    },
  ],
  [
    "the first of two merges into one category",
    "Undo the merge of rent first",
    async (t) => {
      await t.store.mergeCategory("food", "fun");
      const first = await t.latest();
      await t.store.mergeCategory("rent", "fun");
      return [first];
    },
  ],
  [
    "a group with another change between its own",
    "Another change to the same amount came between these. Undo them one at a time",
    async (t) => {
      const cleared = await t.set("rent", null, "2026-12");
      await t.store.mergeCategory("food", "rent");
      await t.store.mergeCategory("fun", "rent");
      return [cleared, await t.latest()];
    },
  ],
];

describe("an undo whose result would be wrong", () => {
  it.each(refusals)("is refused for %s", async (_, reason, made) => {
    const t = await world();
    const ids = await made(t);
    const before = await t.state();
    const outcome =
      ids.length === 1
        ? await t.store.undoChange(ids[0] ?? "", false)
        : await t.store.undoGroup(ids);
    expect(outcome).toMatchObject({ kind: "stale", reason });
    expect(await t.state()).toBe(before);
  });

  it("keeps the amount in force when a skipped line's later change is undone", async () => {
    const t = await world();
    await t.store.run(setPlan, {
      month: "2026-11",
      lines: [
        { category: "rent", planned_cents: 500 },
        { category: "food", planned_cents: 600 },
      ],
    });
    const copied = await t.latest();
    const set = await t.set("rent", 700, "2026-11");
    await t.store.undoChange(copied, false);
    expect((await t.store.undoChange(set, false)).kind).toBe("done");
    expect((await t.byCategory())[1]).toContain('["rent",1000]');
  });

  it("leaves a line a later change cleared again", async () => {
    const t = await world();
    const cleared = await t.set("rent", null, "2027-01");
    await t.store.mergeCategory("food", "rent");
    await t.set("rent", null, "2027-01");
    const before = await t.state();
    expect((await t.store.undoChange(cleared, false)).kind).toBe("stale");
    expect(await t.state()).toBe(before);
  });

  it("goes through after a group undo stepped a line back twice", async () => {
    const t = await world();
    await t.store.mergeCategory("fun", "rent");
    const first = await t.latest();
    const cleared = await t.set("rent", null, "2026-12");
    await t.store.mergeCategory("food", "rent");
    expect((await t.store.undoGroup([cleared, await t.latest()])).kind).toBe("done");
    const outcome = await t.store.undoChange(first, false);
    expect(outcome).toMatchObject({ kind: "done", skipped: [] });
    expect((await t.byCategory())[2]).toContain('["rent",1000]');
  });

  it("goes through where that merge moved nothing in the month", async () => {
    const t = await world();
    await t.set("rent", null, "2026-12");
    await t.store.mergeCategory("rent", "food");
    const merge = await t.latest();
    const later = await t.set("food", 700, "2026-12");
    await t.store.undoChange(merge, false);
    expect((await t.store.undoChange(later, false)).kind).not.toBe("stale");
  });
});

describe("an honest undo after an undo and a redo", () => {
  const rent = async (t: World) => (await t.byCategory())[3];
  const back = async (t: World, id: string) => {
    const outcome = await t.store.undoChange(id, false);
    expect(outcome.kind).toBe("done");
    return outcome.kind === "done" ? outcome.batch.id : "";
  };

  it("undoes the change before one that was redone and undone", async () => {
    const t = await world();
    const first = await t.set("rent", 700, "2027-01");
    const second = await t.set("rent", 800, "2027-01");
    await back(t, await back(t, await back(t, second)));
    await back(t, first);
    expect(await rent(t)).toContain('["rent",1000]');
  });

  it("undoes a session holding a change that was undone and redone", async () => {
    const t = await world();
    const inSession = () =>
      d1Ledger(
        t.db,
        () => "2027-01-15T12:00:00.000Z",
        () => crypto.randomUUID(),
        { kind: "agent", clientId: "cli", name: "Helper", connectionId: "c1" },
        { tool: "set_budget", summary: "set", sessionId: "s1" },
      );
    await inSession().setBudgetLine("2027-01", "rent", 700);
    await inSession().setBudgetLine("2027-01", "rent", 800);
    await back(t, await back(t, await back(t, await t.latest())));
    expect((await t.store.undoSession("s1")).kind).toBe("done");
    expect(await rent(t)).toContain('["rent",1000]');
  });

  it("keeps a redone clear as a later change", async () => {
    const t = await world();
    const cleared = await t.set("rent", null, "2027-01");
    await t.store.mergeCategory("food", "rent");
    const merge = await t.latest();
    const again = await t.set("rent", null, "2027-01");
    await back(t, await back(t, again));
    await back(t, merge);
    const before = await t.state();
    expect((await t.store.undoChange(cleared, false)).kind).toBe("stale");
    expect(await t.state()).toBe(before);
  });

  it("undoes one change of a group that was undone and redone", async () => {
    const t = await world();
    await t.store.mergeCategory("fun", "rent");
    const merge = await t.latest();
    const cleared = await t.set("rent", null, "2027-01");
    const group = await t.store.undoGroup([merge, cleared]);
    await back(t, group.kind === "done" ? group.batch.id : "");
    await back(t, cleared);
    expect(await rent(t)).toContain('["rent",2000]');
  });

  it("undoes a redone change again", async () => {
    const t = await world();
    const first = await t.set("rent", 700, "2027-01");
    await back(t, await back(t, first));
    await back(t, first);
    expect(await rent(t)).toContain('["rent",1000]');
  });
});
