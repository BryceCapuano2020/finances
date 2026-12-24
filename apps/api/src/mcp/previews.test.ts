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
  expect(JSON.stringify(out.value.report ?? [])).not.toContain('"spent"');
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

  it.each([
    ["moving a row to another account", { ids: ["monarch:p"], set: { account: "a2" } }],
    ["a list that moves a row", { updates: [{ id: "monarch:p", set: { account: "a2" } }] }],
  ])("when %s makes it never posted", async (_, args) => {
    const w = await world();
    await w.ledger.upsertTransactions([
      makeTransaction({ id: "monarch:p", date: "2030-02-04", amountCents: -3_333, pending: true }),
      makeTransaction({ id: "plaid:b1", date: "2030-01-02", accountId: "a2" }),
      makeTransaction({ id: "plaid:b2", date: "2030-02-14", accountId: "a2" }),
    ]);
    const from = await spent(w);
    const said = await previewed(w, "update_transactions", args);
    await commit(w, "update_transactions", args);
    const to = await spent(w);
    expect(to).not.toBe(from);
    expect(said).toEqual([{ figure: "spent", month: "2030-02", from_cents: from, to_cents: to }]);
  });

  it("says nothing when a row that pays a bill is renamed", async () => {
    const w = await world();
    const bill = {
      kind: "bill",
      name: "Market",
      amount_cents: -7_720,
      cadence: { every: "month", interval: 1, day: 3 },
      anchor: "2030-02-03",
    };
    await commit(w, "save_schedule_entry", { entries: [bill] });
    const rename = { ids: ["food-2030-02"], set: { merchant: "Zebra Foods" } };
    const from = await spent(w);
    expect(await previewed(w, "update_transactions", rename)).toEqual([]);
    await commit(w, "update_transactions", rename);
    expect(await spent(w)).toBe(from);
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
  const SECRET = "Sh0rtSecret99";

  it.each([
    [
      `Monarch token exchange failed with 400: {"refresh_token":"${SECRET}"}`,
      "Monarch token exchange failed with 400",
    ],
    [
      `MCP tools/call failed: {"message":"{\\"password\\":\\"${SECRET}\\"}"}`,
      "MCP tools/call failed",
    ],
    [`MCP tool error: invalid refresh token ${SECRET}`, "MCP tool error"],
    [
      `Monarch client registration failed with 400: session_id=${SECRET}`,
      "Monarch client registration failed with 400",
    ],
    [`MCP request failed with 500`, "MCP request failed with 500"],
    [`redirect https://example.test/cb?code=${SECRET}`, "Sync failed"],
    [`someone@example.test sent ${SECRET}`, "Sync failed"],
  ])("gives our own words and drops the rest: %s", async (error, shown) => {
    const [source] = await run(error);
    expect(source.error).toBe(shown);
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
