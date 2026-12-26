import { describe, expect, it } from "vitest";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";

type World = Awaited<ReturnType<typeof linkWorld>>;

const on = (world: World, day: string) => {
  world.clock.now = new Date(`${day}T12:00:00Z`);
};

const confirm = async (world: World, picks = PICKS as object) =>
  expect((await world.send("/items/item-1/confirm", picks)).status).toBe(202);

const undo = async (world: World) =>
  expect((await world.send("/runs/link:item-1/undo", {})).status).toBe(200);

const syncDays = async (world: World, days: string[]) => {
  for (const day of days) {
    on(world, day);
    for (const account of world.listed)
      account.balances.current = Number(account.balances.current) + 1;
    await world.sync();
  }
};

const balances = async (world: World, account = "plaid:acc_%") =>
  (
    await world.db
      .prepare(
        `SELECT account_id || ' ' || date || ' ' || balance_cents AS v FROM account_balances
         WHERE account_id LIKE ? ORDER BY 1`,
      )
      .bind(account)
      .all<{ v: string }>()
  ).results.map((r) => r.v);

const before = (rows: string[], day: string) => rows.filter((r) => (r.split(" ")[1] ?? "") < day);

const AWAY = ["2030-11-11", "2030-11-12", "2030-11-13"];
const LATER = "2030-11-20";

describe("linking again days after a link was undone", () => {
  it("puts the bank's daily balances from the days in between back", async () => {
    const world = await linkWorld(5);
    await confirm(world);
    await syncDays(world, AWAY);
    const had = await balances(world);
    expect(had).toHaveLength(8);

    await undo(world);
    expect(await balances(world)).toEqual([]);
    on(world, LATER);
    await confirm(world);

    expect(before(await balances(world), LATER)).toEqual(had);
  });

  it("keeps the days of both earlier links after a second undo", async () => {
    const world = await linkWorld(5);
    await confirm(world);
    await syncDays(world, ["2030-11-11"]);
    await undo(world);
    on(world, "2030-11-14");
    await confirm(world);
    await syncDays(world, ["2030-11-15"]);
    const had = await balances(world);

    await undo(world);
    on(world, LATER);
    await confirm(world);

    expect(before(await balances(world), LATER)).toEqual(had);
  });

  it("does not bring back history copied from an account picked the first time", async () => {
    const world = await linkWorld(5);
    await world.db
      .prepare(
        `INSERT INTO account_balances (account_id, date, balance_cents)
         VALUES ('monarch:m1', '2030-10-01', 111)`,
      )
      .run();
    await confirm(world);
    await syncDays(world, AWAY);
    await undo(world);
    on(world, LATER);
    await confirm(world, { matches: { "plaid:acc_chk": null, "plaid:acc_sav": null } });

    const dates = (await balances(world, "plaid:acc_chk")).map((r) => r.split(" ")[1]);
    expect(dates).toEqual(["2030-11-10", ...AWAY, LATER]);
    expect(before(await balances(world, "monarch:m1"), LATER)).toEqual([
      "monarch:m1 2030-10-01 111",
    ]);
  });
});
