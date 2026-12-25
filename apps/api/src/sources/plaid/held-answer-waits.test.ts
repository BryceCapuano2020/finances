import { describe, expect, it } from "vitest";
import { arrival, heldWorld } from "../../../test/plaid/held-world.ts";

const SAME = { "plaid:new": "monarch:new" };
const AS_NEW = { "plaid:new": null };

const answeredWhileLeftOut = async (matches: Record<string, string | null>) => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  const before = await world.figures();
  const [account] = world.listed.splice(1);
  const answered = await world.send("/items/item-1/confirm", { matches });
  expect(answered.status).toBe(202);
  return {
    world,
    before,
    listAgain: async () => {
      world.listed.push(account as ReturnType<typeof arrival>);
      await world.sync();
      await world.sync();
    },
  };
};

type World = Awaited<ReturnType<typeof heldWorld>>;

const two = async () => {
  const world = await heldWorld([arrival("new"), arrival("two", { mask: "3333" })]);
  await world.sync();
  return world;
};

const asked = async (world: World) =>
  (
    (await (await world.send("/items/item-1/preview")).json()) as {
      accounts: { plaidAccount: string }[];
    }
  ).accounts.map((a) => a.plaidAccount);

const waitingShown = async (world: World) => (await world.items.list())[0]?.waiting;

const rowsOn = (world: World, account: string) =>
  world.column(`SELECT id AS v FROM transactions WHERE account_id = '${account}'`);

const undo = async (world: World) => {
  const { linkSession } = (await (await world.send("/items/item-1/link")).json()) as {
    linkSession: string;
  };
  return world.send(`/runs/${linkSession}/undo`, {});
};

describe("an answer given while the bank leaves the account out", () => {
  it.each([
    ["it is the same account", SAME, 0, 0],
    ["a new account", AS_NEW, 500_000, 3],
  ])("waits and is carried out: %s", async (_, matches, added, kept) => {
    const { world, before, listAgain } = await answeredWhileLeftOut(matches);
    expect(await world.figures()).toEqual(before);
    await world.sync();
    expect(await waitingShown(world)).toBeUndefined();
    await listAgain();
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
    expect(await rowsOn(world, "monarch:new")).toHaveLength(kept);
    expect((await world.figures()).netWorthCents).toBe(before.netWorthCents + added);
    expect(await asked(world)).toEqual([]);
  });

  it.each([
    ["it is the same account", SAME],
    ["a new account", AS_NEW],
  ])("is asked again after Undo: %s", async (_, matches) => {
    const { world, before, listAgain } = await answeredWhileLeftOut(matches);
    expect((await undo(world)).status).toBeLessThan(300);
    await listAgain();
    expect(await asked(world)).toEqual(["plaid:new"]);
    expect(await rowsOn(world, "plaid:new")).toEqual([]);
    expect(await world.figures()).toEqual(before);
  });

  it("is asked again when the account it chose is no longer open", async () => {
    const { world, listAgain } = await answeredWhileLeftOut(SAME);
    await world.db.exec("UPDATE accounts SET closed_on = '2030-11-19' WHERE id = 'monarch:new'");
    await listAgain();
    expect(await asked(world)).toEqual(["plaid:new"]);
  });

  it.each([
    ["an unknown account", { "plaid:new": "monarch:nope" }],
    ["one account twice", { "plaid:new": "monarch:two", "plaid:two": "monarch:two" }],
  ])("refuses %s for one left out", async (_, matches) => {
    const world = await two();
    world.listed.splice(1, 1);
    expect((await world.send("/items/item-1/confirm", { matches })).status).toBe(409);
  });

  it("refuses an account a waiting answer already holds", async () => {
    const world = await two();
    world.listed.splice(1, 1);
    await world.send("/items/item-1/confirm", { matches: SAME });
    const taken = { matches: { "plaid:two": "monarch:new" } };
    expect((await world.send("/items/item-1/confirm", taken)).status).toBe(409);
  });

  it("keeps the good answer when the other one can no longer be done", async () => {
    const world = await two();
    const left = world.listed.splice(1);
    const matches = { ...SAME, "plaid:two": "monarch:two" };
    await world.send("/items/item-1/confirm", { matches });
    await world.db.exec("UPDATE accounts SET closed_on = '2030-11-19' WHERE id = 'monarch:new'");
    world.listed.push(...left);
    await world.sync();
    expect(await rowsOn(world, "plaid:two")).toHaveLength(3);
    expect(await asked(world)).toEqual(["plaid:new"]);
  });

  it("offers Undo for the newest answer", async () => {
    const world = await two();
    world.listed.splice(1, 1);
    await world.send("/items/item-1/confirm", { matches: SAME });
    const state = async () =>
      ((await (await world.send("/items/item-1/link")).json()) as { linkSession: string })
        .linkSession;
    const waits = await state();
    await world.send("/items/item-1/confirm", { matches: { "plaid:two": "monarch:two" } });
    expect(await state()).not.toBe(waits);
  });
});
