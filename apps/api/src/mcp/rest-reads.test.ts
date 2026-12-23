import {
  addDays,
  analyzeRules,
  demoSnapshot,
  duplicatesView,
  historyStart,
  investmentPerformance,
  type Snapshot,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { type Grant, SOME, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call, fakeLedger } from "../../test/mcp-read.ts";
import { investmentInput } from "../db/investment-input.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { findDuplicates } from "./tools/read/duplicates.ts";
import { getInvestments } from "./tools/read/investments.ts";
import { getReference } from "./tools/read/reference.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);

const setup = async () => {
  const f = await writeFixture();
  const twin = (id: string, accountId: string, merchant = "Twin Cafe") =>
    makeTransaction({ id, accountId, merchant, date: "2030-01-10", amountCents: -731 });
  await f.ledger.upsertTransactions([
    twin("monarch:d1", "a2"),
    twin("plaid:d1", "a2"),
    twin("monarch:d2", "a1"),
    twin("plaid:d2", "a1"),
  ]);
  const get = async (path: string) => {
    const env = { DB: f.db } as unknown as Env;
    const res = await buildApp(env, () => ({ verify: async () => true })).request(
      path,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    return res.json() as Promise<any>;
  };
  const ctx = (grant: Grant = {}) => testContext({ db: f.db, now: NOW, ...grant }).ctx;
  return { f, get, ctx };
};

describe("duplicates across accounts", () => {
  it("lists what the Duplicates screen lists, with its total", async () => {
    const { get, ctx } = await setup();
    const view = duplicatesView(await get("/api/duplicates"), false);
    expect(view.count).toBeGreaterThan(1);
    const { data } = await call(findDuplicates, { account: "all" }, ctx());
    expect(data.total_cents).toBe(view.totalCents);
    expect(data.counts).toMatchObject({ sure: view.count, tied: view.tiedCount });
    expect((data.pairs as { remove_id: string }[]).map((p) => p.remove_id).sort()).toEqual(
      [...view.sure, ...view.tied].flatMap((a) => a.pairs.map((p) => p.removeId)).sort(),
    );
  });

  it("counts the unpaired rows of every account", async () => {
    const { f, ctx } = await setup();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "plaid:lonely", accountId: "a1", date: "2030-01-10" }),
    ]);
    const counts = async (account: string) =>
      (await call(findDuplicates, { account }, ctx())).data.counts as Record<string, number>;
    const each = await Promise.all(["a1", "a2"].map(counts));
    const sum = (key: string) => each.reduce((total, c) => total + (c[key] ?? 0), 0);
    const all = await counts("all");
    expect(sum("only_other")).toBeGreaterThan(0);
    expect(all.only_account).toBe(sum("only_account"));
    expect(all.only_other).toBe(sum("only_other"));
  });

  it("keeps to the accounts a limited connection allows", async () => {
    const { ctx } = await setup();
    const { data } = await call(findDuplicates, { account: "all" }, ctx(SOME));
    expect(JSON.stringify(data)).not.toContain("plaid:d1");
    expect(JSON.stringify(data)).toContain("plaid:d2");
  });
});

describe("a rule's use", () => {
  it("counts matches and marks unused rules as the Rules screen does", async () => {
    const { f, get, ctx } = await setup();
    await f.call("save_rule", {
      criteria: { merchant: { op: "eq", value: "Twin Cafe" } },
      actions: { set_category_id: "c1" },
    });
    await f.call("save_rule", {
      criteria: { merchant: { op: "eq", value: "Nobody" } },
      actions: { set_category_id: "c1" },
    });
    const snapshot: Snapshot = await get(`/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`);
    const stats = analyzeRules(snapshot.rules, snapshot.transactions);
    expect(stats.map((s) => s.unused)).toContain(true);
    const args = { sections: ["rules"], response_format: "detailed" };
    const { data } = await call(getReference, args, ctx());
    expect(
      (data.rules as { id: string; matches: number; unused: boolean }[]).map((r) => [
        r.id,
        r.matches,
        r.unused,
      ]),
    ).toEqual(stats.map((s) => [s.id, s.matchIds.length, s.unused]));
  });
});

describe("a rule's use on a limited connection", () => {
  it("is left out, since rows it cannot see may match", async () => {
    const { f, ctx } = await setup();
    await f.call("save_rule", {
      criteria: { merchant: { op: "eq", value: "Twin Cafe" } },
      actions: { set_category_id: "c1" },
    });
    const args = { sections: ["rules"], response_format: "detailed" };
    const { data } = await call(getReference, args, ctx(SOME));
    expect(data.rules).not.toHaveLength(0);
    expect(JSON.stringify(data.rules)).not.toMatch(/unused|matches/);
  });
});

describe("the investment chart", () => {
  it("gives each month's last point of both lines", async () => {
    const from = "2026-06-01";
    const to = demoSnapshot().asOf;
    const { data } = await call(getInvestments, { from, to, series: true });
    const series = data.series as { date: string; value_cents: number }[];
    const perf = investmentPerformance(await investmentInput(fakeLedger(), from, to), from, to);
    const months = new Map(perf.series.map((p) => [p.date.slice(0, 7), p]));
    expect(perf.series.length).toBeGreaterThan(months.size - 1);
    expect(series).toEqual(
      [...months.values()].map((p) => ({ date: p.date, value_cents: p.valueCents })),
    );
    expect(new Set(series.map((p) => p.date.slice(0, 7))).size).toBe(series.length);
    expect(series.at(-1)?.value_cents).toBe(data.portfolio_value_cents);
    const spy = new Map(perf.benchmark?.series.map((p) => [p.date.slice(0, 7), p]));
    expect(data.benchmark_series).toEqual(
      [...spy.values()].map((p) => ({ date: p.date, value_cents: p.valueCents })),
    );
    const bare = await call(getInvestments, { from, to });
    expect(bare.data.series).toBeUndefined();
  });

  it("gives every day of both lines on request, for up to a year", async () => {
    const to = demoSnapshot().asOf;
    const from = addDays(to, -365);
    const { data } = await call(getInvestments, { from, to, series: true, interval: "day" });
    const perf = investmentPerformance(await investmentInput(fakeLedger(), from, to), from, to);
    const days = (rows: { date: string; valueCents: number }[] = []) =>
      rows.map((p) => ({ date: p.date, value_cents: p.valueCents }));
    expect(data.series).toEqual(days(perf.series));
    expect(data.benchmark_series).toEqual(days(perf.benchmark?.series));
    const long = await call(getInvestments, {
      from: addDays(to, -367),
      to,
      series: true,
      interval: "day",
    });
    expect(long.isError).toBe(true);
  });
});
