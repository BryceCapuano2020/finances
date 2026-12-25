import { describe, expect, it } from "vitest";
import { testContext } from "../../test/mcp.ts";
import { bank, world } from "../../test/plaid/replaced-world.ts";
import { limitStore } from "./limits.ts";
import { TOOLS } from "./registry.ts";
import { runTool } from "./run.ts";

const NOW = new Date("2030-12-05T12:00:00Z");
const LUMP = "monarch:lump";
const A = "plaid:a";
const B = "plaid:b";

interface Figures {
  start_value_cents: number | null;
  value_cents: number | null;
}

const call = async (db: D1Database, name: string, args: object, accountIds?: string[]) => {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error(`no ${name}`);
  const { ctx, context } = testContext({
    db,
    now: NOW,
    tool: name,
    ...(accountIds && { accountIds }),
  });
  const limits = limitStore(db, ctx.connection.id, NOW, "UTC", () => "h1");
  const said = (await runTool(tool, { ...args }, context, limits)) as unknown as {
    ok: boolean;
    value: { portfolio: Figures; series?: { value_cents: number }[] };
  };
  expect(said).toMatchObject({ ok: true });
  return said.value;
};

const reads = async ({ db }: { db: D1Database }, accountIds?: string[]) => {
  const { portfolio } = await call(db, "get_holdings", {}, accountIds);
  const { series = [] } = await call(db, "get_investments", { series: true }, accountIds);
  return {
    portfolio,
    series: series.map((p) => p.value_cents).filter((cents, i, all) => cents !== all[i - 1]),
  };
};

const replaced = async () => {
  const w = await world();
  await w.link("2030-11-01", [bank("a", 400_000), bank("b", 600_000)]);
  await w.replace(["a", "b"], true);
  await w.link("2030-11-02", [bank("other", 300_000)]);
  const holdings = async (args: object, accountIds?: string[]) =>
    (await call(w.db, "get_holdings", args, accountIds)).portfolio;
  const investments = async (accountIds?: string[]) => (await reads(w, accountIds)).series[0];
  return { ...w, holdings, investments };
};

describe("investments for some accounts after others replaced an imported one", () => {
  it.each([
    ["a part", A, 400_000],
    ["another part", B, 600_000],
    ["an account that took over nothing", "plaid:other", 300_000],
  ])("starts %s from its own first balance", async (_, account, cents) => {
    const w = await replaced();
    expect(await w.holdings({ account })).toMatchObject({
      start_value_cents: cents,
      value_cents: cents,
    });
  });

  it.each([
    ["one of its parts", [LUMP, A], 400_000],
    ["none of its parts", [LUMP, "plaid:other"], 300_000],
    ["no part and not the imported one", ["plaid:other"], 300_000],
  ])("leaves it out for a connection that sees %s", async (_, ids, cents) => {
    const w = await replaced();
    expect(await w.holdings({}, ids)).toMatchObject({
      start_value_cents: cents,
      value_cents: cents,
    });
  });

  it("leaves it out of get_investments for a connection that sees one of its parts", async () => {
    const w = await replaced();
    expect(await w.investments([LUMP, A])).toBe(400_000);
  });

  it("keeps it for a connection that sees it and every part", async () => {
    const w = await replaced();
    const all = await w.holdings({});
    const ids = [LUMP, A, B, "plaid:other", "monarch:ira-one", "monarch:ira-two"];
    expect(await w.holdings({}, ids)).toEqual(all);
    expect(all).toMatchObject({ start_value_cents: 1_800_000, value_cents: 1_800_000 });
  });
});

describe("Investments beside net worth with a hidden part", () => {
  it("keeps the imported history and drops only the hidden account", async () => {
    const w = await world();
    await w.link("2030-11-01", [bank("a", 400_000), bank("b", 350_000), bank("c", 250_000)]);
    await w.replace(["a", "b", "c"], true);
    await w.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'plaid:c'").run();
    const { portfolio, series } = await reads(w);
    const net = await w.view();
    expect({
      netWorth: [net.startCents, net.currentCents, net.changeCents],
      line: net.series.map((p) => p.cents).filter((cents, i, all) => cents !== all[i - 1]),
    }).toEqual({
      netWorth: [1_500_000, 1_250_000, -250_000],
      line: [1_500_000, 1_250_000],
    });
    expect([portfolio.start_value_cents, portfolio.value_cents]).toEqual([1_500_000, 1_250_000]);
    expect(series).toEqual([1_500_000, 1_250_000]);
  });
});
