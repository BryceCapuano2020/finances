import { beforeEach, describe, expect, it } from "vitest";
import { testContext } from "../../test/mcp.ts";
import { applied, ping, testUndo, testWrite } from "../../test/mcp-tools.ts";
import type { Outcome, ToolContext, WriteResult } from "./contract.ts";
import { LIMITS, limitStore } from "./limits.ts";
import type { CallContext } from "./run.ts";
import { runTool } from "./run.ts";

const NOW = new Date("2026-03-15T12:00:00Z");
let db: D1Database;
let ctx: ToolContext;
let context: CallContext;
let ids = 0;
const store = (connectionId = "conn-1", now = NOW) =>
  limitStore(db, connectionId, now, "UTC", () => `id-${++ids}`);

beforeEach(() => {
  ({ db, ctx, context } = testContext({ now: NOW }));
  applied.length = 0;
});

const write = async (args: Record<string, unknown>, limits = store(), tool = testWrite) =>
  (await runTool(tool, { note: "n", ...args }, context, limits)) as Outcome<WriteResult>;

const code = (o: Outcome<unknown>) => (o.ok ? "ok" : o.error.code);

describe("runTool", () => {
  it("checks the scope inside the handler", async () => {
    const read = testContext({ scopes: ["ledger:read"] }).context;
    expect(code(await runTool(testWrite, { rows: 1, note: "n" }, read, store()))).toBe(
      "insufficient_scope",
    );
    expect(code(await runTool(ping, {}, read, store()))).toBe("ok");
  });

  it("applies a small write and reports rows left", async () => {
    const r = await write({ rows: 3 });
    expect(r.ok && r.value).toMatchObject({
      change_id: "change-1",
      dry_run: false,
      rows_changed: 3,
      daily_rows_left: 4997,
    });
    expect(applied).toEqual([3]);
  });

  it("shows the first 50 rows and counts the rest", async () => {
    const r = await write({ rows: 60, dry_run: true });
    expect(r.ok && [r.value.rows.length, r.value.more_rows]).toEqual([50, 10]);
    expect(applied).toEqual([]);
  });

  it("needs a dry-run handle above 100 rows", async () => {
    expect(code(await write({ rows: 101 }))).toBe("dry_run_required");
    const dry = await write({ rows: 101, dry_run: true });
    if (!dry.ok) throw new Error("dry run failed");
    expect(dry.value.expires_at).toBe("2026-03-15T12:10:00.000Z");
    const handle = dry.value.preview_handle;
    expect(code(await write({ rows: 101, preview_handle: handle }))).toBe("ok");
  });

  it("refuses a handle from other args, another connection or after 10 minutes", async () => {
    const dry = await write({ rows: 101, dry_run: true });
    const handle = dry.ok ? dry.value.preview_handle : "";
    expect(code(await write({ rows: 102, preview_handle: handle }))).toBe("preview_mismatch");
    expect(code(await write({ rows: 101, preview_handle: handle }, store("conn-2")))).toBe(
      "preview_mismatch",
    );
    const later = store("conn-1", new Date(NOW.getTime() + LIMITS.previewTtlMs));
    expect(code(await write({ rows: 101, preview_handle: handle }, later))).toBe("preview_expired");
    expect(code(await write({ rows: 101, preview_handle: "made-up" }))).toBe("preview_mismatch");
  });

  it("stops at the daily cap with the reset day, and dry runs are free", async () => {
    ctx.connection.dailyRowCap = 150;
    expect(code(await write({ rows: 100 }))).toBe("ok");
    for (let i = 0; i < 3; i++) expect(code(await write({ rows: 60, dry_run: true }))).toBe("ok");
    const r = await write({ rows: 60 });
    expect(!r.ok && r.error).toMatchObject({
      code: "daily_limit",
      details: { daily_rows_left: 50, resets_on: "2026-03-16" },
    });
    expect(code(await write({ rows: 50 }))).toBe("ok");
    const tomorrow = store("conn-1", new Date("2026-03-16T00:30:00Z"));
    expect(code(await write({ rows: 50 }, tomorrow))).toBe("ok");
  });

  it("exempts undo from the cap and the 100-row rule", async () => {
    ctx.connection.dailyRowCap = 10;
    expect(code(await runTool(testUndo, { rows: 500 }, context, store()))).toBe("ok");
    expect(await store().rowsUsedToday()).toBe(0);
  });

  it("replays an idempotency key and refuses it with other args", async () => {
    const first = await write({ rows: 2, idempotency_key: "k1" });
    const again = await write({ rows: 2, idempotency_key: "k1" });
    expect(again).toEqual(first);
    expect(applied).toHaveLength(1);
    expect(code(await write({ rows: 3, idempotency_key: "k1" }))).toBe("idempotency_conflict");
  });

  it("limits calls per minute", async () => {
    const limits = store();
    for (let i = 0; i < LIMITS.callsPerMinute; i++)
      expect(code(await runTool(ping, {}, context, limits))).toBe("ok");
    const r = await runTool(ping, {}, context, limits);
    expect(!r.ok && r.error).toMatchObject({
      code: "call_limit",
      details: { retry_after_seconds: 60 },
    });
    const next = store("conn-1", new Date(NOW.getTime() + 60_000));
    expect(code(await runTool(ping, {}, context, next))).toBe("ok");
  });
});
