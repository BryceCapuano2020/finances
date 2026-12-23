import { expect, it } from "vitest";
import { arrival, heldWorld } from "../../../test/plaid/held-world.ts";

type World = Awaited<ReturnType<typeof heldWorld>>;

const listed = async (world: World) => {
  const body = (await (await world.send("/items")).json()) as {
    items: { waiting: boolean; matching: boolean; newAccounts: boolean }[];
  };
  const { waiting = false, matching = false, newAccounts } = body.items[0] ?? {};
  return { waiting, matching, newAccounts };
};

const token = async (world: World, extra: object = {}) => {
  await world.send("/link-token", { itemId: "item-1", ...extra });
  return world.plaidBody("/link/token/create");
};

it("asks the account picker only when adding accounts", async () => {
  const world = await heldWorld([arrival("new")]);
  expect(await token(world, { addAccounts: true })).toMatchObject({
    update: { account_selection_enabled: true },
  });
  expect(await token(world)).not.toHaveProperty("update");
});

it("shows Review as soon as the bank reports the added account", async () => {
  const world = await heldWorld([arrival("new")]);
  await world.db.prepare("UPDATE plaid_items SET new_accounts = 1").run();
  await world.send("/items/item-1/repaired", {});
  expect((await listed(world)).newAccounts).toBe(true);
  await world.send("/items/item-1/repaired", { addedAccounts: true });
  expect(await listed(world)).toEqual({ waiting: true, matching: false, newAccounts: false });
});

it("says when a match is running", async () => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  await world.claim({ matches: { "plaid:new": "monarch:new" } });
  expect(await listed(world)).toMatchObject({ matching: true });
});

it("offers a discarded account again through Add account", async () => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  await world.send("/items/item-1/discard", {});
  expect((await listed(world)).waiting).toBe(false);
  await token(world, { addAccounts: true });
  expect((await listed(world)).waiting).toBe(false);
  await world.send("/items/item-1/repaired", { addedAccounts: true });
  expect((await listed(world)).waiting).toBe(true);
});

it("stops asking for an account the bank no longer lists", async () => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  world.listed.splice(1);
  await world.sync();
  expect((await listed(world)).waiting).toBe(false);
});

it("keeps waiting when the bank answers with no accounts", async () => {
  const world = await heldWorld([arrival("new")]);
  await world.sync();
  world.listed.splice(0);
  await world.sync();
  expect((await listed(world)).waiting).toBe(true);
});
