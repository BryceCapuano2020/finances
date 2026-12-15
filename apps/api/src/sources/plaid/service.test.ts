import { describe, expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { testContext } from "../../../test/mcp.ts";
import { fakePlaid, plaidEnv, seedItem } from "../../../test/plaid/fake.ts";
import type { Env } from "../../env.ts";
import type { Outcome, WriteResult } from "../../mcp/contract.ts";
import { limitStore } from "../../mcp/limits.ts";
import { TOOLS } from "../../mcp/registry.ts";
import { runTool } from "../../mcp/run.ts";
import { tryLock } from "./locks.ts";
import { plaidService } from "./service.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = async (env: (db: D1Database) => Env = plaidEnv, grant = {}) => {
  const db = testD1();
  const fake = fakePlaid();
  const items = await seedItem(db);
  const pending: Promise<unknown>[] = [];
  const { context } = testContext({
    db,
    now: NOW,
    ...grant,
    plaid: (ledger) =>
      plaidService(env(db), { fetch: fake.fetchFn, now: () => NOW }, ledger, (p) =>
        pending.push(p),
      ),
  });
  let n = 0;
  const call = (name: string, args: Record<string, unknown> = {}) => {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const limits = limitStore(db, "conn-1", NOW, "UTC", () => `h${n++}`);
    return runTool(tool, args, context, limits) as Promise<Outcome<WriteResult>>;
  };
  const syncCalls = () => fake.seen.filter((s) => s.path === "/transactions/sync").length;
  const done = () => Promise.all(pending);
  return { db, items, call, syncCalls, done };
};

const value = (outcome: Outcome<WriteResult>) => {
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value;
};

const runIdOf = (result: WriteResult) =>
  (result.rows[0]?.after as { run_id: string } | undefined)?.run_id ?? "";

const transactionCount = async (db: D1Database) =>
  (await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>())?.n;

describe("sync_now", () => {
  it("previews on a dry run and writes nothing", async () => {
    const f = await setup();
    const result = value(await f.call("sync_now", { dry_run: true }));
    expect(result.dry_run).toBe(true);
    expect(result.rows_changed).toBe(1);
    expect(result.rows[0]).toMatchObject({ entity: "connection", entity_id: "item-1" });
    expect(f.syncCalls()).toBe(0);
    expect(await transactionCount(f.db)).toBe(0);
  });

  it("syncs, returns run ids and counts", async () => {
    const f = await setup();
    const result = value(await f.call("sync_now", { connection: "item-1" }));
    expect(result.summary).toContain("1 run");
    expect(result.rows[0]?.after).toMatchObject({ transactions: 3, removed: 2 });
    expect(runIdOf(result)).not.toBe("");
    expect(await transactionCount(f.db)).toBe(3);
  });

  it("replays the same key without syncing twice", async () => {
    const f = await setup();
    const first = value(await f.call("sync_now", { idempotency_key: "k1" }));
    const calls = f.syncCalls();
    expect(value(await f.call("sync_now", { idempotency_key: "k1" }))).toEqual(first);
    expect(f.syncCalls()).toBe(calls);
    const other = await f.call("sync_now", { idempotency_key: "k1", connection: "item-1" });
    expect(!other.ok && other.error.code).toBe("idempotency_conflict");
  });

  it("joins a running sync and reports status", async () => {
    const f = await setup();
    await tryLock(f.db, NOW);
    const result = value(await f.call("sync_now"));
    expect(result.summary).toContain("already running");
    expect(result.rows).toEqual([]);
    expect(f.syncCalls()).toBe(0);
    const row = await f.db
      .prepare("SELECT sync_requested_at FROM plaid_items WHERE item_id = 'item-1'")
      .first<{ sync_requested_at: string | null }>();
    expect(row?.sync_requested_at).not.toBeNull();
  });

  it("refuses unknown and paused connections", async () => {
    const f = await setup();
    const unknown = await f.call("sync_now", { connection: "nope" });
    expect(!unknown.ok && unknown.error.code).toBe("not_found");
    await f.items.setStatus("item-1", "paused", NOW.toISOString());
    const paused = await f.call("sync_now", { connection: "item-1" });
    expect(!paused.ok && paused.error.code).toBe("conflict");
  });
});

describe("undo_sync_run", () => {
  const synced = async () => {
    const f = await setup();
    const run = runIdOf(value(await f.call("sync_now")));
    return { f, run };
  };

  it("previews counts on a dry run and changes nothing", async () => {
    const { f, run } = await synced();
    const result = value(await f.call("undo_sync_run", { run_id: run, dry_run: true }));
    expect(result.summary).toContain("3 transactions");
    expect(result.rows[0]?.before).toMatchObject({ transactions: 3 });
    expect(await transactionCount(f.db)).toBe(3);
  });

  it("undoes the run, rewinds the cursor and pauses the connection", async () => {
    const { f, run } = await synced();
    value(await f.call("undo_sync_run", { run_id: run }));
    expect(await transactionCount(f.db)).toBe(0);
    const row = await f.db
      .prepare("SELECT status, cursor FROM plaid_items WHERE item_id = 'item-1'")
      .first();
    expect(row).toEqual({ status: "paused", cursor: null });
    const again = await f.call("undo_sync_run", { run_id: run });
    expect(!again.ok && again.error.code).toBe("already_undone");
  });

  it("replays the same key", async () => {
    const { f, run } = await synced();
    const first = value(await f.call("undo_sync_run", { run_id: run, idempotency_key: "u1" }));
    expect(value(await f.call("undo_sync_run", { run_id: run, idempotency_key: "u1" }))).toEqual(
      first,
    );
  });

  it("refuses while a sync holds the lock", async () => {
    const { f, run } = await synced();
    await tryLock(f.db, NOW);
    const result = await f.call("undo_sync_run", { run_id: run });
    expect(!result.ok && result.error.code).toBe("conflict");
    expect(await transactionCount(f.db)).toBe(3);
  });

  it("refuses an unknown run", async () => {
    const f = await setup();
    const result = await f.call("undo_sync_run", { run_id: "nope" });
    expect(!result.ok && result.error.code).toBe("not_found");
  });
});

describe("resume_connection and mark_repaired", () => {
  it("resumes a paused connection, with a dry run first", async () => {
    const f = await setup();
    await f.items.setStatus("item-1", "paused", NOW.toISOString());
    const preview = value(
      await f.call("resume_connection", { connection: "item-1", dry_run: true }),
    );
    expect(preview.rows[0]).toMatchObject({ field: "status", before: "paused", after: "live" });
    expect((await f.items.list())[0]?.status).toBe("paused");
    const first = value(
      await f.call("resume_connection", { connection: "item-1", idempotency_key: "r1" }),
    );
    await f.done();
    expect((await f.items.list())[0]?.status).toBe("live");
    expect(
      value(await f.call("resume_connection", { connection: "item-1", idempotency_key: "r1" })),
    ).toEqual(first);
    const live = await f.call("resume_connection", { connection: "item-1" });
    expect(!live.ok && live.error.code).toBe("conflict");
  });

  it("marks a connection repaired and clears its error", async () => {
    const f = await setup();
    await f.items.setError("item-1", "ITEM_LOGIN_REQUIRED", NOW.toISOString());
    const preview = value(await f.call("mark_repaired", { connection: "item-1", dry_run: true }));
    expect(preview.rows[0]).toMatchObject({ before: "ITEM_LOGIN_REQUIRED", after: null });
    expect((await f.items.list())[0]?.error).toBe("ITEM_LOGIN_REQUIRED");
    value(await f.call("mark_repaired", { connection: "item-1", idempotency_key: "m1" }));
    await f.done();
    expect((await f.items.list())[0]?.error).toBeNull();
    const unknown = await f.call("mark_repaired", { connection: "nope" });
    expect(!unknown.ok && unknown.error.code).toBe("not_found");
  });
});

describe("list_connections", () => {
  it("lists status without tokens", async () => {
    const f = await setup();
    const outcome = await f.call("list_connections");
    const text = JSON.stringify(outcome);
    expect(text).toContain('"institution":"Test Bank"');
    expect(text).toContain('"status":"live"');
    expect(text).not.toContain("access-secret-1");
    expect(text).not.toContain("token");
  });
});

describe("guards", () => {
  it("refuses cleanly when Plaid is not configured", async () => {
    const f = await setup((db) => ({ DB: db }) as Env);
    for (const name of ["list_connections", "sync_now"]) {
      const outcome = await f.call(name);
      expect(!outcome.ok && outcome.error.code).toBe("plaid_not_configured");
    }
  });

  it("refuses a connection limited to some accounts", async () => {
    const f = await setup(plaidEnv, { accountIds: ["a1"] });
    const outcome = await f.call("sync_now");
    expect(!outcome.ok && outcome.error.code).toBe("account_not_allowed");
  });
});
