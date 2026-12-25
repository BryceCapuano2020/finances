import { describe, expect, it } from "vitest";
import { type Arrival, arrival, heldWorld, NOW } from "../../../test/plaid/held-world.ts";

const card = (key: string) => arrival(key, { twin: false });
const SAME = { "plaid:new": "plaid:old" };
const AS_NEW = { "plaid:new": null };

const swapped = async (removedWithSwap: boolean) => {
  const world = await heldWorld([card("old")]);
  await world.sync();
  await world.db.exec(
    "UPDATE transaction_overrides SET notes = NULL; UPDATE transactions SET category_id = 'food' WHERE id = 'plaid:old-t2'",
  );
  const before = await world.figures();
  const remove = () => world.gone.push(...[0, 1, 2].map((i) => ({ transaction_id: `old-t${i}` })));
  if (removedWithSwap) remove();
  world.listed.splice(1, Number.POSITIVE_INFINITY, card("new") as Arrival);
  await world.sync();
  if (!removedWithSwap) {
    remove();
    await world.sync();
  }
  return { world, before };
};

type World = Awaited<ReturnType<typeof heldWorld>>;

const answer = (world: World, matches: Record<string, string | null>) =>
  world.send("/items/item-1/confirm", { matches });

const rowsOn = (world: World, account: string) =>
  world.column(`SELECT id AS v FROM transactions WHERE account_id = '${account}'`);

const categories = (world: World) =>
  world.column("SELECT amount_cents || ' ' || category_id AS v FROM transactions");

const undo = async (world: World) => {
  const { linkSession } = (await (await world.send("/items/item-1/link")).json()) as {
    linkSession: string;
  };
  return world.send(`/runs/${linkSession}/undo`, {});
};

describe.each([
  ["with the new id", true],
  ["before the answer", false],
])("old rows the bank removes %s", (_, together) => {
  it("counts them as before while nobody has answered, 36 days on", async () => {
    const { world, before } = await swapped(together);
    world.deps.now = () => new Date(NOW.getTime() + 36 * 86_400_000);
    await world.sync();
    expect(await rowsOn(world, "plaid:old")).toHaveLength(3);
    expect((await world.figures()).netWorthCents).toBe(before.netWorthCents);
  });

  it("keeps what was set on them for the same account", async () => {
    const { world, before } = await swapped(together);
    const set = await categories(world);
    await answer(world, SAME);
    await world.sync();
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
    expect(await categories(world)).toEqual(set);
    expect(await world.figures()).toEqual(before);
    await undo(world);
    expect(await rowsOn(world, "plaid:old")).toHaveLength(3);
    expect(await world.figures()).toEqual(before);
  });

  it("drops them for a new account, and Undo brings them back", async () => {
    const { world } = await swapped(together);
    await answer(world, AS_NEW);
    expect(await rowsOn(world, "plaid:old")).toEqual([]);
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
    expect((await undo(world)).status).toBeLessThan(300);
    await world.sync();
    expect(await rowsOn(world, "plaid:old")).toHaveLength(3);
    expect(await rowsOn(world, "plaid:new")).toEqual([]);
  });

  it.each([
    ["the question is dismissed", (w: World) => w.send("/items/item-1/discard", {})],
    [
      "the old account is closed",
      (w: World) =>
        w.db.exec("UPDATE accounts SET closed_on = '2030-11-20' WHERE id = 'plaid:old'"),
    ],
  ])("drops them once %s", async (_, decide) => {
    const { world } = await swapped(together);
    await decide(world);
    await world.sync();
    expect(await rowsOn(world, "plaid:old")).toEqual([]);
  });
});

it("drops a pending row the bank cancelled once it is the same account", async () => {
  const world = await heldWorld([card("old")]);
  await world.sync();
  await world.db.exec("UPDATE transactions SET pending = 1 WHERE id = 'plaid:old-t2'");
  world.gone.push({ transaction_id: "old-t2" });
  world.listed.splice(1, Number.POSITIVE_INFINITY, {
    ...card("new"),
    charges: card("new").charges.slice(0, 2),
  });
  await world.sync();
  await answer(world, SAME);
  await world.sync();
  expect(await rowsOn(world, "plaid:new")).toEqual(["plaid:new-t0", "plaid:new-t1"]);
});
