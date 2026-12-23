import { visibleRows } from "@finances/core";
import { expect, it } from "vitest";
import { charge, pendingWorld, posted } from "../../../test/plaid/pending-world.ts";

type World = Awaited<ReturnType<typeof pendingWorld>>;

const OTHER = { name: "Payer", merchant_name: "Payer", amount: -12.5 };

const EDITS: Record<string, (w: World) => Promise<void>> = {
  category: (w) => w.edit("p1", { categoryId: "fun" }),
  name: (w) => w.edit("p1", { merchant: "Lunch" }),
  note: (w) => w.edit("p1", { notes: "with friends" }),
  reviewed: (w) => w.edit("p1", { reviewed: true }),
  excluded: (w) => w.edit("p1", { countAsSpending: false }),
  tags: (w) => w.tag("p1"),
  splits: (w) => w.split("p1"),
  payback: async (w) => {
    await w.edit("p1", { categoryId: "food" });
    await w.link("payback", "p1", "other");
  },
  transfer: (w) => w.link("transfer", "p1", "other"),
};

const edited = async (name: string) => {
  const world = await pendingWorld();
  await world.sync({ added: [charge("p1"), posted("other", OTHER)] });
  await EDITS[name]?.(world);
  return world;
};

const carried = async (name: string) => {
  const world = await edited(name);
  await world.sync({ added: [posted("q1", { pending_transaction_id: "p1" })], removed: ["p1"] });
  return world.state();
};

it.each(Object.keys(EDITS))("keeps a %s when the posted row arrives a sync later", async (name) => {
  const world = await edited(name);
  await world.sync({ removed: ["p1"] });
  expect(await world.kept()).toEqual(["plaid:p1"]);
  await world.sync({ added: [posted("q1", { pending_transaction_id: "p1" })] });
  expect(await world.state()).toEqual(await carried(name));
  expect(await world.kept()).toEqual([]);
});

it.each(Object.keys(EDITS))("keeps a %s when the posted row names nothing", async (name) => {
  const world = await edited(name);
  await world.sync({ added: [posted("q1")], removed: ["p1"] });
  expect(await world.state()).toEqual(await carried(name));
  expect(await world.kept()).toEqual([]);
});

const noted = async (w: World) =>
  (await w.state()).overrides.map((o) => [o.transaction_id, o.notes]);

const removedWithNote = async (...rows: ReturnType<typeof charge>[]) => {
  const world = await pendingWorld();
  await world.sync({ added: rows.length ? rows : [charge("p1")] });
  await world.edit("p1", { notes: "mine" });
  return world;
};

it.each([
  ["another amount", { amount: 13 }],
  ["another shop", { name: "Bike Works", merchant_name: "Bike Works" }],
  ["a date too far off", { date: "2030-11-07" }],
  ["money the other way", { amount: -12.5 }],
])("keeps the note unmoved for %s", async (_, over) => {
  const world = await removedWithNote();
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1", over)] });
  expect(await noted(world)).toEqual([]);
  expect(await world.kept()).toEqual(["plaid:p1"]);
});

it("takes a changed amount when the bank names the pending row", async () => {
  const world = await removedWithNote();
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1", { amount: 15, pending_transaction_id: "p1" })] });
  expect(await noted(world)).toEqual([["plaid:q1", "mine"]]);
});

it("moves nothing when two posted rows could be the charge", async () => {
  const world = await removedWithNote();
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1"), posted("q2")] });
  expect(await noted(world)).toEqual([]);
  expect(await world.kept()).toEqual(["plaid:p1"]);
});

it("moves nothing when two removed charges could be the row", async () => {
  const world = await removedWithNote(charge("p1"), charge("p2"));
  await world.sync({ removed: ["p1", "p2"] });
  await world.sync({ added: [posted("q1")] });
  expect(await noted(world)).toEqual([]);
});

it("moves nothing when a waiting pending row could be the row", async () => {
  const world = await removedWithNote(charge("p1"), charge("p2"));
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1")] });
  expect(await noted(world)).toEqual([]);
});

it("leaves nothing that counts when the charge never posts", async () => {
  const world = await pendingWorld();
  await world.sync({ added: [charge("p1")] });
  await world.edit("p1", { notes: "mine", categoryId: "fun" });
  await world.split("p1");
  await world.sync({ removed: ["p1"] });
  const state = await world.state();
  expect([state.rows, state.overrides, state.splits]).toEqual([[], [], []]);
});

it("undoes a run that kept edits and a run that moved them", async () => {
  const world = await removedWithNote();
  const before = await world.state();
  const removal = await world.sync({ removed: ["p1"] });
  const arrival = await world.sync({ added: [posted("q1")] });
  await world.bank.undoSession(arrival.runId as string, { allowSync: true });
  expect(await world.kept()).toEqual(["plaid:p1"]);
  expect((await world.state()).rows).toEqual([]);
  await world.bank.undoSession(removal.runId as string, { allowSync: true });
  expect(await world.kept()).toEqual([]);
  expect(await world.state()).toEqual(before);
});

it.each(["payback", "transfer"] as const)(
  "keeps a %s between two charges that both leave before they post",
  async (kind) => {
    const world = await pendingWorld();
    await world.sync({ added: [charge("p1"), charge("p2", OTHER)] });
    await world.edit("p1", { categoryId: "food" });
    await world.link(kind, "p1", "p2");
    await world.sync({ removed: ["p1", "p2"] });
    await world.sync({ added: [posted("q1")] });
    await world.sync({ added: [posted("q2", OTHER)] });
    const { paybacks, transfers } = await world.state();
    expect([...paybacks, ...transfers].map((l) => Object.values(l))).toEqual([
      ["plaid:q1", "plaid:q2", 1],
    ]);
  },
);

it("rescales a split when the named posted row changed its amount", async () => {
  const world = await edited("splits");
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1", { amount: 25, pending_transaction_id: "p1" })] });
  const [split] = (await world.state()).splits;
  const lines = JSON.parse(String(split?.lines_json)) as { amountCents: number }[];
  expect(lines.map((l) => l.amountCents)).toEqual([-2000, -500]);
});

it("gives the edits back when the same pending row returns", async () => {
  const world = await removedWithNote();
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [charge("p1")] });
  expect(await noted(world)).toEqual([["plaid:p1", "mine"]]);
  expect(await world.kept()).toEqual([]);
});

const seeded = (seed: number) => {
  let s = seed;
  return (below: number) => {
    s = (s * 48271) % 2147483647;
    return s % below;
  };
};

const shuffled = <T>(items: T[], next: (below: number) => number) => {
  const left = [...items];
  return items.map(() => left.splice(next(left.length), 1)[0] as T);
};

it.each(Array.from({ length: 60 }, (_, i) => i + 1))(
  "leaves each note on its own charge or kept, in any order (seed %i)",
  async (seed) => {
    const next = seeded(seed * 977);
    const twins = next(2) === 0;
    const charges = [1, 2].map((i) => ({
      i,
      named: next(2) === 0,
      over: twins ? {} : { name: `Shop ${i}`, merchant_name: `Shop ${i}` },
    }));
    const world = await pendingWorld();
    await world.sync({ added: charges.map((c) => charge(`p${c.i}`, c.over)) });
    for (const c of charges) await world.edit(`p${c.i}`, { notes: `note ${c.i}` });
    const events = shuffled(
      charges.flatMap((c) => [
        { removed: `p${c.i}` },
        {
          added: posted(`q${c.i}`, {
            ...c.over,
            ...(c.named ? { pending_transaction_id: `p${c.i}` } : {}),
          }),
        },
      ]),
      next,
    );
    while (events.length) {
      const batch = events.splice(0, 1 + next(events.length));
      await world.sync({
        added: batch.flatMap((e) => ("added" in e ? [e.added] : [])),
        removed: batch.flatMap((e) => ("removed" in e ? [e.removed] : [])),
      });
    }
    const overrides = await noted(world);
    const kept = await world.all("SELECT transaction_id, state_json FROM kept_pending_edits");
    for (const c of charges) {
      const note = `note ${c.i}`;
      const on = overrides.filter(([, text]) => text === note).map(([id]) => id);
      const held = kept.filter((k) => String(k.state_json).includes(note));
      expect(on.length + held.length).toBe(1);
      expect(on.every((id) => id === `plaid:q${c.i}`)).toBe(true);
      if (c.named) expect(on).toEqual([`plaid:q${c.i}`]);
    }
    expect((await world.state()).rows.map((r) => r.id)).toEqual(["plaid:q1", "plaid:q2"]);
  },
  20_000,
);

it("still moves the note when the sync is retried after the move failed", async () => {
  const world = await removedWithNote();
  await world.db
    .prepare(
      "CREATE TRIGGER halt BEFORE DELETE ON kept_pending_edits BEGIN SELECT RAISE(ABORT, 'cut'); END",
    )
    .run();
  const events = { added: [posted("q1")], removed: ["p1"] };
  await expect(world.sync(events)).rejects.toThrow();
  await world.db.prepare("DROP TRIGGER halt").run();
  await world.sync(events);
  expect(await noted(world)).toEqual([["plaid:q1", "mine"]]);
});

const links = async (w: World) => {
  const { paybacks, transfers } = await w.state();
  return [...paybacks, ...transfers].map((l) => Object.values(l));
};

const linkedPair = async (kind: "payback" | "transfer") => {
  const world = await pendingWorld();
  await world.sync({ added: [charge("p1"), charge("p2", OTHER)] });
  await world.edit("p1", { categoryId: "food" });
  await world.link(kind, "p1", "p2");
  return world;
};

const SEPARATE: Record<string, Parameters<World["sync"]>[0][]> = {
  "the other end posting by name after one left": [
    { removed: ["p1"] },
    { added: [posted("q2", { ...OTHER, pending_transaction_id: "p2" })], removed: ["p2"] },
    { added: [posted("q1")] },
  ],
  "both leaving apart, first end back first": [
    { removed: ["p1"] },
    { removed: ["p2"] },
    { added: [posted("q1")] },
    { added: [posted("q2", OTHER)] },
  ],
  "both leaving apart, second end back first": [
    { removed: ["p1"] },
    { removed: ["p2"] },
    { added: [posted("q2", OTHER)] },
    { added: [posted("q1")] },
  ],
  "the other end back before it left": [
    { removed: ["p1"] },
    { added: [posted("q1")] },
    { added: [posted("q2", { ...OTHER, pending_transaction_id: "p2" })], removed: ["p2"] },
  ],
};

it.each(Object.keys(SEPARATE).flatMap((n) => [[n, "payback"] as const, [n, "transfer"] as const]))(
  "keeps a link with %s (%s)",
  async (name, kind) => {
    const world = await linkedPair(kind);
    for (const events of SEPARATE[name] ?? []) await world.sync(events);
    expect(await links(world)).toEqual([["plaid:q1", "plaid:q2", 1]]);
  },
);

it("does not link a charge twice when its partner was linked again by hand", async () => {
  const world = await edited("transfer");
  await world.sync({
    added: [posted("third", { ...OTHER, name: "Third", merchant_name: "Third" })],
  });
  await world.sync({ removed: ["p1"] });
  await world.link("transfer", "third", "other");
  await world.sync({ added: [posted("q1")] });
  expect(await links(world)).toEqual([["plaid:third", "plaid:other", 1]]);
});

it("follows a category merged while the edits were kept", async () => {
  const world = await edited("splits");
  await world.edit("p1", { categoryId: "fun" });
  await world.sync({ removed: ["p1"] });
  await world.user.mergeCategory("fun", "food");
  await world.sync({ added: [posted("q1")] });
  const { overrides, splits } = await world.state();
  expect(overrides.map((o) => o.category_id)).toEqual(["food"]);
  expect(String(splits[0]?.lines_json)).not.toContain("fun");
});

it("shows the removed note in history and nothing of the kept storage", async () => {
  const world = await removedWithNote();
  const { runId } = await world.sync({ removed: ["p1"] });
  const rows = await world.all(
    `SELECT tbl FROM change_rows r JOIN change_batches b ON b.id = r.batch_id WHERE b.session_id = '${runId}'`,
  );
  expect(rows.map((r) => r.tbl)).toContain("kept_pending_edits");
  const [batch] = (await world.user.changes(null, 1)).batches;
  expect(JSON.stringify(batch?.rows)).toContain("mine");
  expect(batch?.rows.filter((r) => r.entityId.startsWith("kept:"))).not.toEqual([]);
  expect(visibleRows(batch?.rows ?? []).filter((r) => r.entityId.startsWith("kept:"))).toEqual([]);
});

it("is not held up by an old cancelled charge from another week", async () => {
  const world = await pendingWorld();
  await world.sync({ added: [charge("p0", { date: "2030-10-01" })] });
  await world.sync({ removed: ["p0"] });
  await world.sync({ added: [charge("p1")] });
  await world.edit("p1", { notes: "mine" });
  await world.sync({ removed: ["p1"] });
  await world.sync({ added: [posted("q1")] });
  expect(await noted(world)).toEqual([["plaid:q1", "mine"]]);
});
