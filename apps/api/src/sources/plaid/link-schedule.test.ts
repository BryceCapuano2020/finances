import { saveScheduleEntry } from "@finances/core";
import { describe, expect, it, vi } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { linkWorld, NOW, PICKS } from "../../../test/plaid/link-world.ts";
import { d1Ledger } from "../../db/ledger.ts";

const insert = (db: D1Database, id: string, accountId: string | null, state = "confirmed") =>
  db
    .prepare(
      `INSERT INTO schedule_entries (id, kind, name, payees_json, account_id, category_id,
         amount_cents, amount_varies, cadence_json, anchor, state, updated_at)
       VALUES (?, 'bill', 'Gone Shop', '["Gone Shop"]', ?, 'food', -500, 0,
         '{"every":"month","interval":1,"day":5}', '2030-11-05', ?, 'x')`,
    )
    .bind(id, accountId, state);

const entries = async (db: D1Database) =>
  (
    await db
      .prepare(
        "SELECT id, account_id, category_id, state FROM schedule_entries WHERE id LIKE 'manual:%' ORDER BY id",
      )
      .all()
  ).results;

const row = (id: string, account_id: string | null, state = "confirmed") => ({
  id,
  account_id,
  category_id: "food",
  state,
});

const BEFORE = [
  row("manual:dismissed", "monarch:m1", "dismissed"),
  row("manual:mine", "monarch:m1"),
  row("manual:open", null),
  row("manual:other", "elsewhere"),
  row("manual:twin", "plaid:acc_chk"),
];
const AFTER = [
  row("manual:dismissed", "plaid:acc_chk", "dismissed"),
  row("manual:mine", "plaid:acc_chk"),
  row("manual:open", null),
  row("manual:other", "elsewhere"),
  row("manual:twin", "plaid:acc_chk"),
];

const seeded = async () => {
  const world = await linkWorld(3);
  await world.db.batch(BEFORE.map((e) => insert(world.db, e.id, e.account_id, e.state)));
  return world;
};

const confirm = async (world: Awaited<ReturnType<typeof seeded>>, picks: object = PICKS) =>
  expect((await world.send("/items/item-1/confirm", picks)).status).toBe(202);

const undo = async (world: Awaited<ReturnType<typeof seeded>>) =>
  expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);

describe("linking over an imported account", () => {
  it("moves every entry of that account and no other", async () => {
    const world = await seeded();
    await confirm(world);
    expect(await entries(world.db)).toEqual(AFTER);
  });

  it("puts them back when the link is undone, and moves them when linked again", async () => {
    const world = await seeded();
    await confirm(world);
    await undo(world);
    expect(await entries(world.db)).toEqual(BEFORE);
    await confirm(world);
    expect(await entries(world.db)).toEqual(AFTER);
  });

  it("refuses to undo the undo, leaving them where they were", async () => {
    const world = await seeded();
    await confirm(world);
    await undo(world);
    const ledger = d1Ledger(world.db, () => NOW.toISOString());
    const undone = await world.db
      .prepare("SELECT id FROM change_batches WHERE undoes IS NOT NULL ORDER BY seq DESC")
      .all<{ id: string }>();
    for (const { id } of undone.results)
      expect(await ledger.undoChange(id, false)).toEqual({ kind: "relink" });
    expect(await entries(world.db)).toEqual(BEFORE);
  });

  it("undoes the link after the owner edited a moved entry, keeping the edit", async () => {
    const world = await seeded();
    await confirm(world);
    const ledger = d1Ledger(world.db, () => NOW.toISOString());
    await ledger.run(saveScheduleEntry, {
      entries: [{ id: "manual:mine", create: false, name: "Renamed" }],
    });
    await undo(world);
    expect(await entries(world.db)).toEqual(BEFORE);
    const name = world.db.prepare("SELECT name FROM schedule_entries WHERE id = 'manual:mine'");
    expect(await name.first("name")).toBe("Renamed");
  });

  it("leaves entries alone when the account is linked as new", async () => {
    const world = await seeded();
    await confirm(world, { matches: {} });
    expect(await entries(world.db)).toEqual(BEFORE);
  });

  it("finishes the link when an entry changes account as it is being moved", async () => {
    const world = await seeded();
    const prepare = world.db.prepare.bind(world.db);
    const spy = vi.spyOn(world.db, "prepare").mockImplementation((sql) => {
      if (sql.includes("write_guards") && sql.includes("schedule_entries")) {
        spy.mockRestore();
        void prepare(
          "UPDATE schedule_entries SET account_id = 'elsewhere' WHERE id = 'manual:mine'",
        ).run();
      }
      return prepare(sql);
    });
    await confirm(world);
    const moved = await entries(world.db);
    expect(moved).toEqual(AFTER.map((e) => (e.id === "manual:mine" ? row(e.id, "elsewhere") : e)));
    const status = prepare("SELECT status FROM plaid_items WHERE item_id = 'item-1'");
    expect(await status.first("status")).toBe("live");
  });
});
