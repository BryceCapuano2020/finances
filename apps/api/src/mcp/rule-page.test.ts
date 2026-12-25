import { historyStart, ruleActivity, type Snapshot, type Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeRule, makeTransaction } from "../../test/builders.ts";
import { type Grant, SOME, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getReference } from "./tools/read/reference.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);

const hit = (id: string, date: string, extra: Partial<Transaction> = {}) =>
  makeTransaction({ id, date, merchant: "Zed Shop", rawDescription: "ZED SHOP", ...extra });

const setup = async (rows: Transaction[]) => {
  const f = await writeFixture();
  await f.ledger.upsertTransactions(rows);
  const zed = { merchant: { op: "contains" as const, value: "Zed" } };
  await f.ledger.replaceRules("manual", [
    makeRule({ id: "rz", criteria: zed }),
    makeRule({ id: "other", criteria: { ...zed, accountIds: ["a2"] } }),
  ]);
  const ctx = (grant: Grant) => testContext({ db: f.db, now: NOW, ...grant }).ctx;
  const page = async (args: object, grant: Grant = {}) =>
    (await call(getReference, args, ctx(grant))).data as any;
  const search = async (args: object, grant: Grant = {}) =>
    (await call(searchTransactions, args, ctx(grant))).data as any;
  const screen = async (): Promise<Snapshot> => {
    const env = { DB: f.db, APP_TIME_ZONE: "UTC" } as unknown as Env;
    const app = buildApp(env, () => ({ verify: async () => true }));
    const res = await app.request(
      `/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    return res.json() as Promise<Snapshot>;
  };
  return { page, search, screen };
};

const HISTORY = [
  hit("z0", "2027-03-05"),
  hit("z1", "2029-10-05"),
  hit("z2", "2029-10-08"),
  hit("z3", "2029-12-05"),
  hit("z4", "2030-01-05", { accountId: "a2" }),
  hit("z5", "2030-02-01"),
];

const ids = (out: any) => out.rows.map((r: { id: string }) => r.id);

describe("a rule's page", () => {
  it("gives the figures and rows of the page", async () => {
    const { page, search, screen } = await setup(HISTORY);
    const shown = ruleActivity(await screen(), "rz", TODAY);
    expect(shown.rows.length).toBeGreaterThan(3);
    expect(await page({ rule: "rz" })).toEqual({
      currency: "USD",
      rule_page: {
        matches: shown.rows.length,
        since: shown.since,
        average_month: shown.average,
        months: shown.months,
      },
    });
    expect(ids(await search({ rule: "rz" }))).toEqual(shown.rows.map((t) => t.id));
  });

  it("counts a replaced pending copy once, everywhere a rule is read", async () => {
    const source = { accountId: "a2" };
    const { page, search } = await setup([
      hit("monarch:p", "2029-12-05", { ...source, pending: true }),
      hit("plaid:q", "2029-12-06", source),
    ]);
    const rules = { sections: ["rules"], response_format: "detailed" };
    const preview = { id: "rz", criteria: { merchant: { op: "contains", value: "Zed" } } };
    const listed = (await page(rules)).rules.find((r: { id: string }) => r.id === "rz");
    expect((await page({ rule: "rz" })).rule_page.matches).toBe(1);
    expect(listed.matches).toBe(1);
    expect((await page({ preview_rule: preview })).preview.transaction_ids).toEqual(["plaid:q"]);
    expect(ids(await search({ rule: "rz" }))).toEqual(["plaid:q"]);
  });

  it("gives no average before a month is complete", async () => {
    const { page } = await setup([hit("z5", "2030-02-01")]);
    const out = (await page({ rule: "rz" })).rule_page;
    expect(out).toMatchObject({ matches: 1, average_month: null });
  });

  it("counts only a limited connection's accounts", async () => {
    const { page, search } = await setup(HISTORY);
    const whole = (await page({ rule: "rz" })).rule_page.matches;
    expect((await page({ rule: "rz" }, SOME)).rule_page.matches).toBeLessThan(whole);
    expect(ids(await search({ rule: "rz" }, SOME))).not.toContain("z4");
    expect(JSON.stringify(await page({ rule: "other" }, SOME))).toContain("No rule");
  });

  it("says when no rule has that id", async () => {
    const { page, search } = await setup(HISTORY);
    expect(JSON.stringify(await page({ rule: "nope" }))).toContain("No rule");
    expect(JSON.stringify(await search({ rule: "nope" }))).toContain("No rule");
  });
});
