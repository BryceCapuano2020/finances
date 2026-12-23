import { addMonths, headlineSpentCents } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { NOW as LINK_NOW, linkWorld, PICKS } from "../../test/plaid/link-world.ts";
import { linkState, startLink } from "../sources/plaid/link-confirm.ts";
import { getOverview } from "./tools/read/overview.ts";

const older = Array.from({ length: 24 }, (_, i) => addMonths("2027-02", i)).map((month) =>
  makeTransaction({ id: `old-${month}`, date: `${month}-07`, categoryId: "c1" }),
);
const back = makeTransaction({
  id: "back",
  date: "2030-02-12",
  amountCents: 1_200,
  merchant: "Friend",
  categoryId: "pay",
});

const world = async () => {
  const w = await screenWorld([...older, back]);
  const now = new Date(`${TODAY}T12:00:00Z`);
  const call = assistant(w.db, { DB: w.db } as never, {} as never, now);
  return { ...w, call };
};
type World = Awaited<ReturnType<typeof world>>;

const spent = async (w: World) => headlineSpentCents(await w.screen(), TODAY);

const commit = async (w: World, name: string, args: object) => {
  const out = await w.call(name, { ...args, dry_run: false });
  expect(out.ok, JSON.stringify(out)).toBe(true);
};

const previewed = async (w: World, name: string, args: object) => {
  const out = await w.call(name, { ...args, dry_run: true });
  expect(out.ok, JSON.stringify(out)).toBe(true);
  return (out.value.report ?? []).filter((r: { figure?: string }) => r.figure === "spent");
};

const PAYBACK = {
  kind: "payback",
  action: "link",
  charge_id: "food-2030-02",
  payback_id: "back",
};

describe("a dry run names the spent figure before and after", () => {
  it.each([
    [
      "excluding",
      "update_transactions",
      { ids: ["food-2030-02"], set: { counts_as_spending: false } },
    ],
    ["recategorizing", "update_transactions", { ids: ["food-2030-02"], set: { category: "move" } }],
    [
      "a list of updates",
      "update_transactions",
      { updates: [{ id: "more-2030-02", set: { category: "move" } }] },
    ],
    ["linking a payback", "link_transactions", PAYBACK],
  ])("when %s, as the screen then shows", async (_, name, args) => {
    const w = await world();
    const from = await spent(w);
    const said = await previewed(w, name, args);
    await commit(w, name, args);
    const to = await spent(w);
    expect(to).not.toBe(from);
    expect(said).toEqual([{ figure: "spent", month: "2030-02", from_cents: from, to_cents: to }]);
  });

  it("when unlinking a payback, and when clearing the spending flag", async () => {
    const w = await world();
    await commit(w, "link_transactions", PAYBACK);
    const exclude = { ids: ["home-2030-02"], set: { counts_as_spending: false } };
    await commit(w, "update_transactions", exclude);
    for (const [name, args] of [
      ["link_transactions", { ...PAYBACK, action: "unlink" }],
      ["update_transactions", { ids: ["home-2030-02"], clear_counts_as_spending: true }],
    ] as const) {
      const from = await spent(w);
      const said = await previewed(w, name, args);
      await commit(w, name, args);
      expect(said).toEqual([
        { figure: "spent", month: "2030-02", from_cents: from, to_cents: await spent(w) },
      ]);
    }
  });

  it("says nothing when the figure does not move", async () => {
    const w = await world();
    const args = { ids: ["old-2027-03"], set: { counts_as_spending: false } };
    expect(await previewed(w, "update_transactions", args)).toEqual([]);
    const notes = { ids: ["food-2030-02"], set: { notes: "seen" } };
    expect(await previewed(w, "update_transactions", notes)).toEqual([]);
  });
});

describe("list_connections while history moves", () => {
  it("gives the step the app shows", async () => {
    const link = await linkWorld(12);
    const call = assistant(link.db, link.env, link.plaidDeps, LINK_NOW);
    const idle = await call("list_connections", {});
    expect(idle.value.rows[0]).not.toHaveProperty("moving_history");
    const item = await link.items.get("item-1");
    if (!item) throw new Error("no item");
    await startLink(link.deps(), item, PICKS);
    const state = await linkState(link.db, "item-1");
    const out = await call("list_connections", {});
    expect(state?.total).toBeGreaterThan(0);
    expect(out.value.rows[0]).toMatchObject({
      status: "linking",
      moving_history: { done: state?.done, total: state?.total },
    });
  });
});

describe("get_overview on a source that failed", () => {
  const run = async (error: string, accountIds?: string[]) => {
    const w = await world();
    await w.ledger.recordSync({
      source: "monarch",
      startedAt: "2030-02-15T10:00:00Z",
      finishedAt: "2030-02-15T10:00:05Z",
      ok: false,
      counts: {},
      error,
    } as never);
    if (!accountIds) return (await w.read(getOverview, {})).sync;
    const out = await w.call("get_overview", {}, accountIds);
    return out.value.sync;
  };
  const SECRET = "Zm9vYmFyYmF6cXV4cXV1eDEyMzQ1Njc4OTA";

  it.each([
    `token failed with 400: {"refresh_token":"${SECRET}"}`,
    `request failed: Authorization: Bearer ${SECRET}`,
    `redirect https://example.test/cb?code=shortcode99&state=x for someone@example.test`,
    `MCP tools/call failed: {"message":"bad ${SECRET}"}`,
  ])("shows the error without secrets: %s", async (error) => {
    const [source] = await run(error);
    expect(source.error).toBeTruthy();
    for (const secret of [SECRET, "shortcode99", "someone@"])
      expect(source.error).not.toContain(secret);
  });

  it("cuts a long error", async () => {
    const [source] = await run(`MCP request failed ${"word ".repeat(200)}`);
    expect(source.error.startsWith("MCP request failed word")).toBe(true);
    expect(source.error).toHaveLength(200);
  });

  it("keeps the error from a limited connection", async () => {
    const [source] = await run("Monarch is not connected", ["a1"]);
    expect(source).not.toHaveProperty("error");
  });
});
