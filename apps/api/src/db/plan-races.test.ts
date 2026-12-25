import { setPlan } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import {
  BASE,
  CATEGORIES,
  type Category,
  type Change,
  MONTHS,
  model,
  seeded,
  setup,
} from "../../test/plan.ts";

type Context = Awaited<ReturnType<typeof setup>>;
type Write = () => unknown;
type Cell = [Category, number | null, string?];

const overlap = async (db: D1Database, writes: Write[], order: number[]) => {
  const real = db.batch.bind(db);
  const held: (() => Promise<unknown>)[] = [];
  const running: unknown[] = [];
  for (const [i, write] of writes.entries()) {
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    db.batch = <T>(statements: D1PreparedStatement[]) =>
      new Promise<D1Result<T>[]>((resolve, reject) => {
        held[i] = () => real<T>(statements).then(resolve, reject);
        arrive();
      });
    const done = Promise.resolve(write());
    running.push(done);
    await Promise.race([arrived, done]);
  }
  db.batch = real;
  for (const i of order) await held[i]?.();
  await Promise.all(running);
};

const paths = {
  route:
    ({ app }: Context, [category, cents, month = "2027-02"]: Cell): Write =>
    () =>
      app.request(`/budget/${month}/${category}`, {
        method: cents === null ? "DELETE" : "PUT",
        ...(cents === null ? {} : { body: JSON.stringify({ plannedCents: cents }) }),
      }),
  ledger:
    ({ store }: Context, [category, cents, month = "2027-02"]: Cell): Write =>
    () =>
      cents === null
        ? store.deleteBudgetLine(month, category)
        : store.setBudgetLine(month, category, cents),
  set_plan:
    ({ store }: Context, [category, cents, month = "2027-02"]: Cell): Write =>
    () =>
      store.run(setPlan, { month, lines: [{ category, planned_cents: cents }] }),
};

const following = () => setup("2027-02-15", "2027-01");

const BOTH = [
  [0, 1],
  [1, 0],
];

const cases: { name: string; cells: Cell[]; february: Record<string, number>[] }[] = [
  {
    name: "two lines",
    cells: [
      ["rent", 1_111],
      ["food", 2_222],
    ],
    february: [{ ...BASE, rent: 1_111, food: 2_222 }],
  },
  {
    name: "one line twice",
    cells: [
      ["rent", 1_111],
      ["rent", 2_222],
    ],
    february: [
      { ...BASE, rent: 2_222 },
      { ...BASE, rent: 1_111 },
    ],
  },
  {
    name: "a clear and an edit",
    cells: [
      ["rent", null],
      ["food", 2_222],
    ],
    february: [{ food: 2_222, fun: BASE.fun }],
  },
  {
    name: "two clears",
    cells: [
      ["rent", null],
      ["food", null],
    ],
    february: [{ fun: BASE.fun }],
  },
  {
    name: "January and February",
    cells: [
      ["rent", 1_111, "2027-01"],
      ["food", 2_222],
    ],
    february: [{ ...BASE, food: 2_222 }],
  },
  {
    name: "one line in January and February",
    cells: [
      ["rent", 1_111, "2027-01"],
      ["rent", 2_222],
    ],
    february: [{ ...BASE, rent: 2_222 }],
  },
];

describe.each(["route", "ledger", "set_plan"] as const)("two %s writes in flight", (path) => {
  it.each(cases.flatMap((c) => BOTH.map((order) => ({ ...c, order }))))(
    "keep $name, committed $order",
    async ({ cells, february, order }) => {
      const context = await following();
      await overlap(
        context.db,
        cells.map((cell) => paths[path](context, cell)),
        order,
      );
      expect(await context.shown("2027-02")).toEqual(
        february[order[0] === 0 ? 0 : february.length - 1],
      );
    },
  );
});

describe("several writes in flight", () => {
  it.each([[[0, 1, 2, 3, 4]], [[4, 3, 2, 1, 0]]])("keeps five cells, %s", async (order) => {
    const context = await following();
    await context.store.upsertCategories(
      ["gas", "gym"].map((id) => makeCategory({ id, name: id })),
    );
    const cells = ["rent", "food", "fun", "gas", "gym"] as Category[];
    await overlap(
      context.db,
      cells.map((c, i) => paths.route(context, [c, 1_000 + i])),
      order,
    );
    expect(await context.shown("2027-02")).toEqual(
      Object.fromEntries(cells.map((c, i) => [c, 1_000 + i])),
    );
  });

  it("leaves a zero line when every line is cleared at once", async () => {
    const context = await following();
    await overlap(
      context.db,
      CATEGORIES.map((c) => paths.ledger(context, [c, null])),
      [0, 1, 2],
    );
    expect(await context.shown("2027-02")).toEqual({ fun: 0 });
  });

  it.each(BOTH)(
    "keeps a followed month and the one that follows it, %i then %i",
    async (...order) => {
      const context = await setup("2027-03-15", "2027-01");
      await overlap(
        context.db,
        [
          paths.ledger(context, ["rent", 1_111, "2027-02"]),
          paths.ledger(context, ["food", 2_222, "2027-03"]),
        ],
        order,
      );
      expect(await context.shown("2027-02")).toEqual({ ...BASE, rent: 1_111 });
      expect(await context.shown("2027-03")).toEqual({ ...BASE, food: 2_222 });
    },
  );

  it.each(BOTH)("keeps an edit and an undo, %i then %i", async (...order) => {
    const context = await setup("2027-01-15", "2027-01");
    const rent = await context.set("rent", 120_000, "2027-01");
    context.clock.date = "2027-02-15";
    await overlap(
      context.db,
      [() => context.undo(rent), paths.route(context, ["food", 2_222])],
      order,
    );
    expect(await context.shown("2027-01")).toEqual(BASE);
    expect(await context.shown("2027-02")).toEqual({ ...BASE, rent: 120_000, food: 2_222 });
  });

  it.each([
    ["the same amount", ["rent", 2_222] as Cell, ["rent", 1_111] as Cell, 1_111],
    ["a clear", ["rent", 2_222] as Cell, ["rent", null] as Cell, 2_222],
  ])("logs what was there before %s", async (_, first, second, before) => {
    const context = await following();
    await overlap(
      context.db,
      [paths.ledger(context, first), paths.ledger(context, second)],
      [0, 1],
    );
    await context.undo(await context.latest());
    expect((await context.shown("2027-02")).rent).toBe(before === 1_111 ? 2_222 : before);
  });
});

describe("random pairs of overlapping writes", () => {
  it.each(Array.from({ length: 150 }, (_, i) => i + 1))(
    "match the model, history %i",
    async (seed) => {
      const context = await setup("2026-10-15", "2026-10");
      const { db, shown, clock } = context;
      const pick = seeded(seed);
      const m = model();
      const changes: Change[] = [];
      let now = 0;
      const ids = async () =>
        (
          await db.prepare("SELECT id FROM change_batches ORDER BY seq").all<{ id: string }>()
        ).results.map((r) => r.id);
      const hasEarlier = (month: string) => [...m.own.keys()].some((k) => k < month);
      const downOf = (month: string) => {
        const today = MONTHS[now] as string;
        return MONTHS.filter(
          (k) =>
            !m.own.has(k) &&
            (k === month || (k <= today && (m.source(k) ?? "9") <= month && month < k)),
        )
          .map((k) => [k, m.shown(k)] as const)
          .filter(([, plan]) => Object.keys(plan).length);
      };
      const prepare = (avoid?: { month: string; category: Category; undo: boolean }) => {
        const able = changes.filter((c) => !c.undoneBy);
        const change = pick(4) ? undefined : able[able.length - 1 - pick(able.length || 1)];
        const month = change?.month ?? (MONTHS[pick(MONTHS.length)] as string);
        const category = change?.category ?? (CATEGORIES[pick(3)] as Category);
        const same = avoid?.month === month && avoid.category === category;
        if (same && (avoid.undo || change)) return;
        const down = downOf(month);
        const cell = { month, category, undo: !!change };
        const writeDown = () => {
          for (const [k, plan] of down) if (!m.own.has(k)) m.own.set(k, { ...plan });
        };
        if (change) {
          const rewritten = changes
            .slice(changes.indexOf(change) + 1)
            .some(
              (c) => !c.reverses && !c.undoneBy && c.month === month && c.category === category,
            );
          const fits = m.own.get(month)?.[category] === change.after && !rewritten;
          let status = 0;
          let id = "";
          return {
            ...cell,
            write: async () => {
              ({ status, id } = await context.undo(change.id));
            },
            commit: () => {
              expect(status).toBe(fits ? 200 : 409);
              if (!fits) return;
              writeDown();
              const was = m.own.get(month)?.[category];
              if (change.before === undefined || change.after === undefined || was !== undefined)
                m.put(month, category, change.before);
              for (const c of changes) if (c.undoneBy === change.id) delete c.undoneBy;
              change.undoneBy = id;
              return { month, category, before: was, after: change.before, id, reverses: true };
            },
          };
        }
        const was = m.shown(month)[category];
        const only = Object.keys(m.shown(month)).length === 1;
        const typed = pick(6) ? 1_000 + pick(1_000) : was;
        const cents = pick(4) && typed !== undefined ? typed : null;
        const next = cents ?? (only && was !== undefined && hasEarlier(month) ? 0 : undefined);
        return {
          ...cell,
          write: paths[pick(2) ? "route" : "ledger"](context, [category, cents, month]),
          commit: () => {
            if (next === was) return;
            writeDown();
            const before = m.own.get(month)?.[category];
            m.put(month, category, next);
            if (next === undefined && !m.own.has(month) && hasEarlier(month))
              m.put(month, category, 0);
            const after = m.own.get(month)?.[category];
            if (before !== after) return { month, category, before, after, id: "" };
          },
        };
      };
      for (let step = 0; step < 12; step += 1) {
        if (!pick(5)) {
          now = Math.min(now + 1, MONTHS.length - 1);
          clock.date = `${MONTHS[now]}-15`;
        }
        const first = prepare();
        if (!first) continue;
        const second = prepare(first);
        const pair = second ? [first, second] : [first];
        const order = second && pick(2) ? [1, 0] : pair.map((_, i) => i);
        const old = await ids();
        await overlap(
          db,
          pair.map((w) => w.write),
          order,
        );
        const made = (await ids()).filter((id) => !old.includes(id));
        const logged = order.map((i) => pair[i]?.commit()).filter((c) => c !== undefined);
        expect(made.length, `step ${step}`).toBe(logged.length);
        for (const [i, change] of logged.entries())
          changes.push({ ...change, id: made[i] as string });
        for (const month of MONTHS)
          expect(await shown(month), `${step} ${month}`).toEqual(m.shown(month));
      }
    },
  );
});
