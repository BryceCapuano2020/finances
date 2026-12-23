import { PREFERENCES, type PreferenceSpec } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { getNetWorth } from "./tools/read/networth.ts";
import { getReference } from "./tools/read/reference.ts";

const NOW = new Date("2030-02-01T12:00:00Z");
const RANGE = { from: "2029-09-01", to: "2029-09-30", interval: "day" };

const setup = async () => {
  const f = await writeFixture();
  await f.db.prepare("UPDATE accounts SET source = 'manual' WHERE source = 'monarch'").run();
  await f.ledger.recordBalances([{ accountId: "a3", date: "2029-12-01", balanceCents: 40_000 }]);
  await f.ledger.recordBalances([{ accountId: "a2", date: "2029-09-01", balanceCents: 1_000 }]);
  const screen = async (query = "") => {
    const env = { DB: f.db } as unknown as Env;
    const app = buildApp(env, () => ({ verify: async () => true }));
    const res = await app.request(
      `/api/net-worth?from=${RANGE.from}&to=${RANGE.to}${query}`,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    const points = (await res.json()) as { assetsCents: number; liabilitiesCents: number }[];
    return points[0] ? points[0].assetsCents + points[0].liabilitiesCents : null;
  };
  const tool = async () => {
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getNetWorth, RANGE, ctx);
    return (data.series as { net_worth_cents: number }[])[0]?.net_worth_cents;
  };
  return { f, screen, tool };
};

describe("the before-connected switch", () => {
  it("is a preference that the screen and the tool both follow", async () => {
    const { f, screen, tool } = await setup();
    const on = await screen("&backfill=1");
    const off = await screen("&backfill=0");
    expect(on).not.toBe(off);
    expect(await screen("&backfill=saved")).toBe(on);
    expect(await screen()).toBe(off);
    const set = await f.call("set_preferences", { values: { netWorthBackfill: false } });
    expect(set.ok).toBe(true);
    expect(await screen("&backfill=saved")).toBe(off);
    expect(await tool()).toBe(off);
    await f.call("undo_change", { change_id: set.ok ? set.value.change_id : "" });
    expect(await screen("&backfill=saved")).toBe(on);
  });

  it("is set like every other preference in the registry", async () => {
    const { f } = await setup();
    const values = Object.fromEntries(
      Object.entries(PREFERENCES).map(([key, spec]: [string, PreferenceSpec]) => {
        if (spec.type === "boolean") return [key, !spec.default];
        if (spec.type === "enum") return [key, spec.values.find((v) => v !== spec.default)];
        return [key, spec.default === spec.max ? spec.min : spec.max];
      }),
    );
    const set = await f.call("set_preferences", { values });
    expect(set).toMatchObject({ ok: true });
    const { ctx } = testContext({ db: f.db, now: NOW });
    const { data } = await call(getReference, { sections: ["preferences"] }, ctx);
    const read = data.preferences as { key: string; value: unknown }[];
    expect(Object.fromEntries(read.map((p) => [p.key, p.value]))).toEqual(values);
  });
});
