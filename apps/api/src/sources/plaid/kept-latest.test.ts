import { splitTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeCategory } from "../../../test/plaid/../builders.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";

type World = Awaited<ReturnType<typeof linkWorld>>;

const tx = (id: string, over: Record<string, unknown> = {}) =>
  plaidTx(id, { account_id: "acc_chk", amount: 9, date: "2030-11-09", ...over });

const P = tx("p1", { pending: true });
const NAMED = tx("n1", { pending_transaction_id: "p1" });
const BARE = tx("n1");
const GONE = [{ transaction_id: "p1" }];

const WAYS = {
  "named in one sync": [{ added: [NAMED], removed: GONE }],
  "not named in one sync": [{ added: [BARE], removed: GONE }],
  "named a sync later": [{ removed: GONE }, { added: [NAMED] }],
  "not named a sync later": [{ removed: GONE }, { added: [BARE] }],
};

const set = (patch: object) => async (w: World, id: string) =>
  expect(await w.ledger.setOverride(id, patch)).toBe(true);

const split = (first: number | null) => async (w: World, id: string) => {
  const lines =
    first === null
      ? []
      : [
          { category_id: "food", amount_cents: first },
          { category_id: "fun", amount_cents: -900 - first },
        ];
  const done = await w.ledger.run(splitTransaction, { id, account: "plaid:acc_chk", lines });
  expect(done).toMatchObject({ ok: true });
};

const read = async (w: World) => {
  const row = await w.ledger.transactionById("plaid:n1");
  const lines = await w.db
    .prepare("SELECT lines_json AS v FROM transaction_splits WHERE transaction_id = 'plaid:n1'")
    .first<{ v: string }>();
  return {
    note: row?.notes ?? "",
    category: row?.categoryId ?? null,
    name: row?.merchant,
    date: row?.date,
    excluded: row?.countAsSpending === false,
    reviewed: !!row?.reviewed,
    split: lines ? (JSON.parse(lines.v)[0].amountCents as number) : null,
  };
};

type Read = Awaited<ReturnType<typeof read>>;
type Step = (w: World, id: string) => Promise<unknown>;

const FIELDS: Record<string, [Step, Step, Partial<Read>]> = {
  note: [set({ notes: "old" }), set({ notes: "new" }), { note: "new" }],
  category: [set({ categoryId: "food" }), set({ categoryId: "fun" }), { category: "fun" }],
  name: [set({ merchant: "Old" }), set({ merchant: "New" }), { name: "New" }],
  date: [set({ date: "2030-11-01" }), set({ date: "2030-11-02" }), { date: "2030-11-02" }],
  excluded: [set({ countAsSpending: false }), set({ countAsSpending: true }), { excluded: false }],
  reviewed: [set({ reviewed: true }), set({ reviewed: false }), { reviewed: false }],
  split: [split(-100), split(-300), { split: -300 }],
  "cleared note": [set({ notes: "old" }), set({ notes: "" }), { note: "" }],
  "removed split": [split(-100), split(null), { split: null }],
};

const newest = async (w: World) =>
  (
    await w.db
      .prepare(
        "SELECT id FROM plaid_sync_runs WHERE undone_at IS NULL ORDER BY started_at DESC, rowid DESC",
      )
      .first<{ id: string }>()
  )?.id;

const CASES = Object.keys(WAYS).flatMap((way) =>
  Object.keys(FIELDS).flatMap((field) => [1, 2].map((rounds) => [way, field, rounds] as const)),
);

describe("the latest hand edit of a field wins, else the pending one moves", () => {
  it.each(CASES)("%s: %s, undone %i times", async (way, field, rounds) => {
    const world = await linkWorld(5);
    await world.ledger.upsertCategories([makeCategory({ id: "fun", name: "Fun" })]);
    await world.send("/items/item-1/confirm", PICKS);
    await world.sync({ added: [P] });
    const [pending, posted, expected] = FIELDS[field] as (typeof FIELDS)[string];
    const other = field === "name" ? { note: "beside" } : { name: "Beside" };
    await set(field === "name" ? { notes: "beside" } : { merchant: "Beside" })(world, "plaid:p1");
    await pending(world, "plaid:p1");
    for (const events of WAYS[way as keyof typeof WAYS]) await world.sync(events);
    await posted(world, "plaid:n1");
    for (let i = 0; i < rounds; i++) {
      const res = await world.send(`/runs/${await newest(world)}/undo`, {});
      expect(res.status).toBe(200);
      await world.send("/items/item-1/resume", {});
    }
    expect(await read(world)).toMatchObject({ ...expected, ...other });
  });
});

describe("a split that stayed on the posted row", () => {
  const splits = async (w: World) =>
    (
      await w.db
        .prepare("SELECT transaction_id AS id, lines_json AS v FROM transaction_splits")
        .all<{ id: string; v: string }>()
    ).results.map((r) => [
      r.id,
      (JSON.parse(r.v) as { amountCents: number }[]).reduce((sum, l) => sum + l.amountCents, 0),
    ]);

  it.each(["named in one sync", "named a sync later"])(
    "adds up to the new amount and leaves no other: %s",
    async (way) => {
      const world = await linkWorld(5);
      await world.ledger.upsertCategories([makeCategory({ id: "fun", name: "Fun" })]);
      await world.send("/items/item-1/confirm", PICKS);
      await world.sync({ added: [P] });
      await split(-100)(world, "plaid:p1");
      for (const events of WAYS[way as keyof typeof WAYS]) await world.sync(events);
      await split(-300)(world, "plaid:n1");
      await world.send(`/runs/${await newest(world)}/undo`, {});
      const last = WAYS[way as keyof typeof WAYS].at(-1) as { added: object[] };
      const added = last.added.map((row) => ({ ...row, amount: 11 }));
      await world.sync({ ...last, added: added as never });
      await world.send("/items/item-1/resume", {});
      expect(await splits(world)).toEqual([["plaid:n1", -1100]]);
    },
  );
});
