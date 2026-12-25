import type { AccountType } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { assistant } from "../../../test/mcp/bank.ts";
import { type Arrival, arrival, heldWorld, NOW } from "../../../test/plaid/held-world.ts";

const TYPES: AccountType[] = ["cash", "credit", "investment", "loan"];

const card = (key: string, over: Partial<Arrival> = {}) => arrival(key, { twin: false, ...over });

const replaced = async (before = [card("old")], after = [card("new")]) => {
  const world = await heldWorld(before);
  await world.sync();
  const figures = await world.figures();
  world.listed.splice(1, Number.POSITIVE_INFINITY, ...after);
  await world.sync();
  return { world, figures };
};

type World = Awaited<ReturnType<typeof replaced>>["world"];

const offered = async (world: World) => {
  const body = (await (await world.send("/items/item-1/preview")).json()) as {
    accounts: { match: { kind: string; monarch?: string; candidates?: { id: string }[] } }[];
  };
  return body.accounts.map(
    ({ match }) => match.monarch ?? match.candidates?.map((c) => c.id) ?? [],
  );
};

const same = (world: World) =>
  world.send("/items/item-1/confirm", { matches: { "plaid:new": "plaid:old" } });

const rowsOn = (world: World, account: string) =>
  world.column(`SELECT id AS v FROM transactions WHERE account_id = '${account}'`);

describe("an account a bank lists again under a new id", () => {
  it.each(TYPES)("offers the %s account it stopped listing and counts it once", async (type) => {
    const { world, figures } = await replaced([card("old", { type })], [card("new", { type })]);
    expect(await world.figures()).toEqual(figures);
    expect(await offered(world)).toEqual(["plaid:old"]);
    expect((await same(world)).status).toBe(202);
    expect(await rowsOn(world, "plaid:old")).toEqual([]);
    expect(await rowsOn(world, "plaid:new")).toHaveLength(3);
    expect(await world.figures()).toEqual(figures);
    await world.sync();
    expect(await world.figures()).toEqual(figures);
  });

  it("picks neither of two that share the last four digits", async () => {
    const { world } = await replaced([card("old"), card("two")], [card("new")]);
    expect(await offered(world)).toEqual([expect.arrayContaining(["plaid:old", "plaid:two"])]);
  });

  it("asks without picking when there are no last four digits", async () => {
    const { world } = await replaced([card("old", { mask: "" })], [card("new", { mask: "" })]);
    expect(await offered(world)).toEqual([["plaid:old"]]);
  });

  it("adds it as new when the last four digits differ", async () => {
    const { world } = await replaced([card("old")], [card("new", { mask: "3333" })]);
    expect(await world.held()).toEqual([]);
  });

  it("drops the choice when the old id is listed again", async () => {
    const { world } = await replaced();
    world.listed.push(card("old"));
    await world.sync();
    expect(await offered(world)).toEqual([[]]);
    expect((await same(world)).status).toBe(409);
  });

  it("counts once when the old id is listed again after the answer", async () => {
    const { world, figures } = await replaced();
    await same(world);
    world.listed.push(card("old"));
    await world.sync();
    expect(await world.figures()).toEqual(figures);
  });

  it("puts everything back on Undo, deposits too", async () => {
    const type = "investment";
    const { world, figures } = await replaced([card("old", { type })], [card("new", { type })]);
    const flows = () =>
      world.column("SELECT account_id AS v FROM investment_flows WHERE account_id = 'plaid:old'");
    const deposits = await flows();
    await same(world);
    const link = (await (await world.send("/items/item-1/link")).json()) as { linkSession: string };
    expect((await world.send(`/runs/${link.linkSession}/undo`, {})).status).toBeLessThan(300);
    expect(await flows()).toEqual(deposits);
    expect(await rowsOn(world, "plaid:old")).toHaveLength(3);
    expect(await world.figures()).toEqual(figures);
  });

  it("keeps the history of each day", async () => {
    const { world } = await replaced();
    const days = () =>
      world.column(
        "SELECT date || ' ' || SUM(balance_cents) AS v FROM account_balances GROUP BY date",
      );
    const before = await days();
    await same(world);
    expect(await days()).toEqual(before);
  });

  it("changes nothing while the consent has run out, and matches after", async () => {
    const { world, figures } = await replaced();
    const out = {
      get key(): string {
        throw new Error("ITEM_LOGIN_REQUIRED");
      },
    } as Arrival;
    world.listed.push(out);
    expect((await same(world)).status).toBeGreaterThanOrEqual(400);
    expect(await rowsOn(world, "plaid:old")).toHaveLength(3);
    world.listed.pop();
    expect((await same(world)).status).toBe(202);
    expect(await world.figures()).toEqual(figures);
  });

  it("takes the same answer from the assistant", async () => {
    const app = await replaced();
    await same(app.world);
    const { world } = await replaced();
    const call = assistant(world.db, world.env, world.deps, NOW);
    const matches = { "plaid:new": "plaid:old" };
    const out = await call("decide_bank_matches", {
      connection: "item-1",
      action: "confirm",
      matches,
    });
    expect(out).toMatchObject({ ok: true });
    const ledger = async (of: World) => {
      const { accounts, transactions, account_balances } = await dump(of.db);
      return { accounts, transactions, account_balances };
    };
    expect(await ledger(world)).toEqual(await ledger(app.world));
  });
});
