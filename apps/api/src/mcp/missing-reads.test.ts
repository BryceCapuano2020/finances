import {
  autoBudget,
  historyStart,
  type Snapshot,
  suggestBudget,
  thirdPaycheck,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import { arrival, NOW as BANK_NOW, heldWorld } from "../../test/plaid/held-world.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { plaidService } from "../sources/plaid/service.ts";
import { PLAID_TOOLS } from "./tools/plaid/index.ts";
import { getOverview } from "./tools/read/overview.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getReviewQueue } from "./tools/read/review.ts";

const TODAY = "2030-02-01";
const NOW = new Date(`${TODAY}T12:00:00Z`);

const setup = async () => {
  const f = await writeFixture();
  const read = async (tool: Parameters<typeof call>[0], args: object) => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    return (await call(tool, args, ctx)).data as any;
  };
  const screen = async (): Promise<Snapshot> => {
    const env = { DB: f.db, APP_TIME_ZONE: "UTC" } as unknown as Env;
    const app = buildApp(env, () => ({ verify: async () => true }));
    const res = await app.request(
      `/api/snapshot?from=${historyStart(TODAY)}&to=${TODAY}`,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    const loaded = (await res.json()) as Snapshot;
    return { ...loaded, accounts: loaded.accounts.filter((a) => !a.hidden) };
  };
  return { f, read, screen };
};

describe("get_overview insights", () => {
  it("gives each insight's figures, as the card shows", async () => {
    const { f, read } = await setup();
    const stored = await f.ledger.insights();
    expect(stored[0]?.figures.length).toBeGreaterThan(0);
    expect((await read(getOverview, {})).insights).toMatchObject(
      stored.map((i) => ({ key: i.key, figures: i.figures })),
    );
  });
});

describe("get_overview insights for a limited connection", () => {
  it("leaves out figures, which total every account", async () => {
    const { f } = await setup();
    const { ctx } = testContext({ db: f.db, now: NOW, accountIds: ["a2"] });
    const out = (await call(getOverview, {}, ctx)).data as any;
    expect(out.insights.length).toBeGreaterThan(0);
    for (const i of out.insights) expect(i).not.toHaveProperty("figures");
  });
});

describe("get_review_queue", () => {
  it("gives the category a row has now", async () => {
    const { f, read } = await setup();
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "filed", date: "2030-01-20", categoryId: "c2", reviewed: false }),
    ]);
    const rows = (await read(getReviewQueue, {})).rows;
    expect(
      rows.find((r: { transaction_id: string }) => r.transaction_id === "filed"),
    ).toMatchObject({ category_id: "c2", category_name: "Household" });
    expect(rows.find((r: { transaction_id: string }) => r.transaction_id === "t1")).toMatchObject({
      category_id: null,
      category_name: null,
    });
  });
});

describe("get_plan", () => {
  const paid = async () => {
    const made = await setup();
    const added = await made.f.call("save_schedule_entry", {
      entries: [
        {
          kind: "paycheck",
          name: "Pay",
          amount_cents: 1_111,
          cadence: { every: "week", interval: 2 },
          anchor: "2030-03-01",
        },
      ],
    });
    expect(added).toMatchObject({ ok: true });
    await made.f.ledger.upsertTransactions(
      ["2029-11-05", "2029-12-05", "2030-01-05"].map((date, i) =>
        makeTransaction({ id: `h${i}`, date, categoryId: "c2", amountCents: -4_321 }),
      ),
    );
    return made;
  };

  it("names a third paycheck month, as the Budget page does", async () => {
    const { read, screen } = await paid();
    const expected = thirdPaycheck(await screen(), "2030-03");
    expect(expected).not.toBeNull();
    expect((await read(getPlan, { month: "2030-03" })).third_paycheck).toEqual({
      paydays: expected?.paydays,
      route_to_savings_cents: expected?.routeToSavingsCents,
    });
    expect((await read(getPlan, { month: "2030-02" })).third_paycheck).toBeUndefined();
  });

  it("gives the suggested amounts the Budget page offers", async () => {
    const { f, read, screen } = await paid();
    await f.db.prepare("DELETE FROM budget_lines").run();
    const expected = suggestBudget([], autoBudget(await screen(), "2030-04"));
    expect(expected.length).toBeGreaterThan(0);
    const out = await read(getPlan, { month: "2030-04", response_format: "detailed" });
    expect(out.suggested).toEqual(
      expected.map((l) => ({ category_id: l.categoryId, planned_cents: l.plannedCents })),
    );
  });

  it("offers none for a month whose only lines are turned off", async () => {
    const { f, read } = await paid();
    await f.db.prepare("DELETE FROM budget_lines").run();
    await f.call("set_plan", {
      month: "2030-04",
      lines: [{ category: "c1", planned_cents: 500 }],
      off_category_ids: ["c1"],
    });
    const out = await read(getPlan, { month: "2030-04", response_format: "detailed" });
    expect(out.suggested).toBeUndefined();
  });

  it("offers none for a closed month or one with a plan", async () => {
    const { f, read } = await paid();
    await f.call("set_plan", { month: "2030-04", lines: [{ category: "c1", planned_cents: 500 }] });
    for (const month of ["2030-01", "2030-04"])
      expect(
        (await read(getPlan, { month, response_format: "detailed" })).suggested,
      ).toBeUndefined();
  });
});

describe("set_plan", () => {
  it("changes a setting without naming a month", async () => {
    const { f } = await setup();
    const out = await f.call("set_plan", { savings_target_cents: 2_222 });
    expect(out).toMatchObject({ ok: true });
    expect((await f.ledger.budgetSettings())?.savingsTargetCents).toBe(2_222);
  });

  it("still needs a month for lines and copies", async () => {
    const { f } = await setup();
    for (const args of [
      { lines: [{ category: "c1", planned_cents: 100 }] },
      { copy_last_month: true },
    ])
      expect(await f.call("set_plan", args)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
  });
});

describe("list_connections", () => {
  it("says when consent runs out and when the bank has new accounts", async () => {
    const world = await heldWorld([arrival("new")]);
    await world.db
      .prepare("UPDATE plaid_items SET consent_expires_at = ?, new_accounts = 1")
      .bind("2031-01-01T00:00:00Z")
      .run();
    const { ctx } = testContext({
      db: world.db,
      now: BANK_NOW,
      plaid: (ledger) => plaidService(world.env, world.deps, ledger),
    });
    const list = PLAID_TOOLS.find((t) => t.name === "list_connections");
    const out = await call(list as Parameters<typeof call>[0], {}, ctx);
    expect(out.data.rows).toMatchObject([
      { consent_expires_at: "2031-01-01T00:00:00Z", new_accounts: true },
    ]);
  });
});
