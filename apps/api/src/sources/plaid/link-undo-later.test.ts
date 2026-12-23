import { headlineFigures, updateTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";

const tx = (id: string, over: Record<string, unknown> = {}) =>
  plaidTx(id, { account_id: "acc_chk", amount: 9, date: "2030-11-09", ...over });

type World = Awaited<ReturnType<typeof linkWorld>>;

const figures = async (world: World) => {
  const { netWorthCents, spentCents } = headlineFigures(
    await world.ledger.snapshot("2030-01-01", "2030-11-10"),
    "2030-11-10",
  );
  return { netWorthCents, spentCents };
};

const money = async (world: World) => {
  const { accounts, transactions, account_balances } = await dump(world.db);
  return {
    accounts: (accounts as { id: string }[]).map((a) => a.id),
    transactions,
    balances: account_balances,
  };
};

const linked = async (before?: (world: World) => Promise<unknown>) => {
  const world = await linkWorld(5);
  await before?.(world);
  const was = { ...(await money(world)), ...(await figures(world)) };
  expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
  const undo = async () => {
    const res = await world.send("/runs/link:item-1/undo", {});
    return { status: res.status, error: ((await res.json()) as { error?: string }).error };
  };
  const now = async () => ({ ...(await money(world)), ...(await figures(world)) });
  return { ...world, undo, was, now };
};

const moveBalances = (world: World) => {
  for (const account of world.listed)
    account.balances.current = Number(account.balances.current) + 777;
};

const STORIES: Record<string, (w: World) => Promise<void>> = {
  "only balances moving": async (w) => {
    moveBalances(w);
    await w.sync();
  },
  "a new row": async (w) => {
    await w.sync({ added: [tx("l1")] });
  },
  "rows changed, posted and balances moving": async (w) => {
    await w.sync({ added: [tx("l1"), tx("p1", { pending: true, amount: 3 })] });
    moveBalances(w);
    await w.sync({
      added: [tx("q1", { amount: 3, pending_transaction_id: "p1" })],
      modified: [tx("l1", { amount: 11 })],
      removed: [{ transaction_id: "p1" }],
    });
    moveBalances(w);
    await w.sync();
  },
};

describe("undoing a first link after later syncs", () => {
  it.each(Object.keys(STORIES))("leaves every sum as before the link: %s", async (name) => {
    const world = await linked();
    await STORIES[name]?.(world);
    expect(await world.undo()).toEqual({ status: 200, error: undefined });
    expect(await world.now()).toEqual(world.was);
  });

  it("is not stopped by an edit made before the link", async () => {
    const world = await linked((w) => w.ledger.setOverride("monarch:r1", { notes: "earlier" }));
    await world.sync({ added: [tx("l1")] });
    expect(await world.undo()).toMatchObject({ status: 200 });
    expect(await world.now()).toEqual(world.was);
  });
});

const EDITS: Record<string, (w: World) => Promise<unknown>> = {
  "a note on a later row": (w) => w.ledger.setOverride("plaid:l1", { notes: "mine" }),
  "a category on a linked row": (w) =>
    w.ledger.run(updateTransaction, { id: "plaid:tx0", set: { notes: "mine" } }),
  "a rule naming a new account": (w) =>
    w.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Shop" }, accountIds: ["plaid:acc_sav"] },
      actions: { setMerchant: "Grocer" },
    } as never),
  "a saved filter naming a new account": (w) =>
    w.ledger.createSavedFilter({
      name: "Savings",
      query: { accountIds: ["plaid:acc_sav"] },
    } as never),
};

describe("something made after the link", () => {
  it.each(Object.keys(EDITS))("stops the undo, which changes nothing: %s", async (name) => {
    const world = await linked();
    await world.sync({ added: [tx("l1")] });
    expect(await EDITS[name]?.(world)).not.toMatchObject({ ok: false });
    const kept = await dump(world.db);
    const answer = await world.undo();
    expect(answer.status).toBe(409);
    expect(answer.error).toMatch(/^Edited after the link: 1 edit, /);
    expect(await dump(world.db)).toEqual(kept);
  });
});

it("counts two edited rows as two", async () => {
  const world = await linked();
  await world.sync({ added: [tx("l1"), tx("l2", { amount: 4 })] });
  await world.ledger.setOverride("plaid:l1", { notes: "mine" });
  await world.ledger.setOverride("plaid:l2", { notes: "mine too" });
  expect((await world.undo()).error).toMatch(/^Edited after the link: 2 edits, /);
});
