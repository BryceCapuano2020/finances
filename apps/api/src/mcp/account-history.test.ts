import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount } from "../../test/builders.ts";
import { type Grant, SOME, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getNetWorth } from "./tools/read/networth.ts";

const NOW = new Date("2030-02-01T12:00:00Z");
const RANGE = { from: "2029-11-01", to: "2029-12-31" };
const DAYS = [
  ["a3", "2029-10-31", 10],
  ["a3", "2029-11-01", 20],
  ["a3", "2029-11-30", -30],
  ["a3", "2029-12-15", 0],
  ["a2", "2029-11-15", 99],
] as const;

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.recordBalances(
    DAYS.map(([accountId, date, balanceCents]) => ({ accountId, date, balanceCents })),
  );
  const screen = async (account: string) => {
    const env = { DB: f.db } as unknown as Env;
    const res = await buildApp(env, () => ({ verify: async () => true })).request(
      `/api/account-history?from=${RANGE.from}&to=${RANGE.to}`,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    const rows = (await res.json()) as {
      accountId: string;
      date: string;
      balanceCents: number;
    }[];
    return rows
      .filter((r) => r.accountId === account)
      .map((r) => ({ date: r.date, balance_cents: r.balanceCents }));
  };
  const tool = async (args: object, grant: Grant = {}) => {
    const { ctx } = testContext({ db: f.db, now: NOW, ...grant });
    return (await call(getNetWorth, { ...RANGE, ...args }, ctx)).data;
  };
  return { f, screen, tool };
};

describe("an account's balance history", () => {
  it("is the rows the screen draws, day by day", async () => {
    const { screen, tool } = await setup();
    const rows = await screen("a3");
    expect(rows).toHaveLength(3);
    expect((await tool({ account: "a3", interval: "day" })).account_history).toEqual(rows);
  });

  it("keeps each month's last day by default", async () => {
    const { tool } = await setup();
    expect((await tool({ account: "a3" })).account_history).toEqual([
      { date: "2029-11-30", balance_cents: -30 },
      { date: "2029-12-15", balance_cents: 0 },
    ]);
  });

  it("is empty for an account with no balances in the range, and honors a range view", async () => {
    const { tool } = await setup();
    expect((await tool({ account: "a1" })).account_history).toEqual([]);
    const wide = await tool({ account: "a3", range: "ALL", from: undefined, to: undefined });
    expect(wide.account_history).toContainEqual({ date: "2029-12-15", balance_cents: 0 });
  });

  it.each([
    ["a limited connection", SOME, "a3"],
    ["a hidden account", {}, "a5"],
  ] as const)("honors the range for %s", async (_, grant, account) => {
    const { f, tool } = await setup();
    await f.ledger.upsertAccounts([makeAccount({ id: "a5", externalId: "x5", hidden: true })]);
    const old = { date: "2027-03-10", balanceCents: 5 };
    const recent = { date: "2030-01-20", balanceCents: 6 };
    await f.ledger.recordBalances([old, recent].map((b) => ({ accountId: account, ...b })));
    const dates = async (range: string) => {
      const data = await tool({ account, range, from: undefined, to: undefined }, grant);
      return (data.account_history as { date: string }[]).map((b) => b.date);
    };
    expect(await dates("ALL")).toContain(old.date);
    expect(await dates("1M")).toEqual([recent.date]);
  });

  it("is left out unless an account is asked for", async () => {
    const { tool } = await setup();
    expect((await tool({})).account_history).toBeUndefined();
  });

  it("answers for an allowed account and refuses the rest alike", async () => {
    const { tool } = await setup();
    expect((await tool({ account: "a3" }, SOME)).account_history).toHaveLength(2);
    const refused = await tool({ account: "a2" }, SOME);
    expect(refused).toEqual(await tool({ account: "zz" }, SOME));
    expect(JSON.stringify(refused)).toContain("No account with that id");
  });
});
