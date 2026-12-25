import { investmentPerformance } from "@finances/core";
import { describe, expect, it } from "vitest";
import { call, readContext } from "../../../test/mcp-read.ts";
import { bank, world } from "../../../test/plaid/replaced-world.ts";
import { investmentInput } from "../../db/investment-input.ts";
import { getHoldings } from "../../mcp/tools/read/holdings.ts";

const wealth = async (w: Awaited<ReturnType<typeof world>>, to: string, from = "2030-10-01") => {
  const { startValueCents, portfolioValueCents, series, twr, marketChangeCents } =
    investmentPerformance(await investmentInput(w.ledger, from, to), from, to);
  return {
    start: startValueCents,
    now: portfolioValueCents,
    days: [...new Set(series.map((p) => p.valueCents))],
    twr,
    market: marketChangeCents,
  };
};

const linked = async (parts: [string, string, number][], closes: boolean) => {
  const w = await world();
  for (const [i, [day, id, cents]] of parts.entries()) {
    await w.link(day, [bank(id, cents)]);
    await w.replace([id], closes && i === parts.length - 1);
  }
  return w;
};

const ALL: [string, string, number][] = [
  ["2030-11-01", "roth", 500_000],
  ["2030-11-08", "brokerage", 300_000],
  ["2030-11-15", "rollover", 200_000],
];

describe("investments after an imported account is replaced", () => {
  it("starts from the money once while parts are still joining", async () => {
    const w = await linked(ALL.slice(0, 2), false);
    expect(await wealth(w, "2030-11-10")).toMatchObject({
      start: 1_500_000,
      now: 1_500_000,
      days: [1_500_000],
    });
  });

  it("starts from the money once after that was all", async () => {
    const w = await linked(ALL, true);
    expect(await wealth(w, "2030-11-20")).toMatchObject({
      start: 1_500_000,
      now: 1_500_000,
      days: [1_500_000],
    });
  });

  it("keeps a rest left over in the start, with no return made of it", async () => {
    const w = await linked(ALL.slice(0, 2), true);
    expect(await wealth(w, "2030-11-20")).toEqual({
      start: 1_500_000,
      now: 1_300_000,
      days: [1_500_000, 1_300_000],
      twr: null,
      market: null,
    });
  });

  it("starts a later range from what each held then", async () => {
    const w = await linked(ALL, true);
    expect(await wealth(w, "2030-11-20", "2030-11-10")).toMatchObject({
      start: 1_500_000,
      days: [1_500_000],
    });
  });

  it.each([
    ["before the last account came", true, "2030-11-05", "2030-10-06"],
    ["before any account came", true, "2030-10-31", "2030-09-05"],
    ["before the last account came, the rest still open", false, "2030-11-05", "2030-10-06"],
    ["before any account came, the rest still open", false, "2030-10-31", "2030-09-05"],
  ])("tells a range that ends %s, asked later", async (_, closes, to, from) => {
    const w = await linked(ALL, closes);
    await w.link("2030-12-10", []);
    expect(await wealth(w, to, from)).toMatchObject({
      start: 1_500_000,
      now: 1_500_000,
      days: [1_500_000],
    });
  });

  it.each([
    ["a part of it", "plaid:roth", 500_000],
    ["an unrelated account", "monarch:ira-one", 300_000],
  ])("starts get_holdings for %s from its own money", async (_, account, cents) => {
    const w = await linked(ALL, true);
    const ctx = readContext({}, { ledger: w.ledger, today: "2030-11-20" });
    const range = { from: "2030-10-01", to: "2030-11-20" };
    const { data } = await call(getHoldings, { ...range, account }, ctx);
    expect(data).toMatchObject({
      portfolio: { start_value_cents: cents, value_cents: cents },
      accounts: [{ account_id: account, start_value_cents: cents, value_cents: cents }],
    });
  });
});
