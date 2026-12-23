import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { assistant } from "../../test/mcp/bank.ts";
import { fakePlaid, plaidError } from "../../test/plaid/fake.ts";
import { arrival, heldWorld, NOW } from "../../test/plaid/held-world.ts";
import { runPlaidSync } from "../sources/plaid/source.ts";

const setup = async () => {
  const world = await heldWorld([arrival("new")]);
  const call = assistant(world.db, world.env, world.deps, NOW);
  return { ...world, call };
};

const running = (db: D1Database) =>
  db
    .prepare("INSERT INTO plaid_locks (name, expires_at) VALUES ('sync', ?)")
    .bind(new Date(NOW.getTime() + 60_000).toISOString())
    .run();

describe("a sync that is running", () => {
  it("shows on list_connections as it shows on the Refresh button", async () => {
    const w = await setup();
    const screen = async () =>
      ((await (await w.send("/items")).json()) as { syncing?: boolean }).syncing === true;
    const tool = async () => (await w.call("list_connections", {})).value.syncing === true;
    expect([await tool(), await screen()]).toEqual([false, false]);
    await running(w.db);
    expect([await tool(), await screen()]).toEqual([true, true]);
  });
});

describe("a limited connection", () => {
  it.each([true, false])("may not start a sync, dry run %s", async (dry_run) => {
    const w = await setup();
    const out = await w.call("sync_now", { dry_run }, ["plaid:chk"]);
    expect(out).toMatchObject({ ok: false, error: { code: "account_not_allowed" } });
    expect(JSON.stringify(out)).not.toContain("Test Bank");
  });

  const failed = async (
    w: Awaited<ReturnType<typeof setup>>,
    error = "Other Bank: ITEM_LOCKED",
  ) => {
    await w.db
      .prepare(
        `INSERT OR IGNORE INTO plaid_items (item_id, institution_name, institution_id, access_token_enc, status, created_at, updated_at)
         SELECT 'item-2', 'Other Bank', 'ins_other', access_token_enc, 'live', created_at, updated_at FROM plaid_items`,
      )
      .run();
    await w.ledger.recordSync({
      source: "plaid",
      startedAt: NOW.toISOString(),
      finishedAt: NOW.toISOString(),
      ok: false,
      counts: {},
      error,
    });
  };

  it("is not told that a bank it cannot see failed to sync", async () => {
    const w = await setup();
    await failed(w);
    const whole = await w.call("get_overview", {});
    expect(whole.value.sync).toMatchObject([{ source: "plaid", ok: false }]);
    const mine = await w.call("get_overview", {}, ["plaid:chk"]);
    expect(mine.value.sync).toMatchObject([{ source: "plaid", ok: true }]);
  });

  it("is told its own bank is down, though no sign-in is asked for", async () => {
    const w = await setup();
    const down = fakePlaid({ "/accounts/get": () => plaidError("INSTITUTION_DOWN") });
    await w.items.requestSync("item-1", NOW.toISOString());
    await runPlaidSync(w.env, { fetch: down.fetchFn, now: () => NOW });
    const mine = await w.call("get_overview", {}, ["plaid:chk"]);
    expect(mine.value.sync).toMatchObject([{ source: "plaid", ok: false }]);
  });

  it("is told of a failure that hit every bank", async () => {
    const w = await setup();
    await failed(w, "Plaid not configured");
    const mine = await w.call("get_overview", {}, ["plaid:chk"]);
    expect(mine.value.sync).toMatchObject([{ source: "plaid", ok: false }]);
  });

  it("is told nothing of a source none of its accounts come from", async () => {
    const w = await setup();
    await failed(w);
    const mine = await w.call("get_overview", {}, ["monarch:new"]);
    expect(mine.value.sync).toEqual([]);
  });
});
