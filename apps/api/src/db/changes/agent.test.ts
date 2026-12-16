import type { AgentCall } from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";
import { d1Ledger } from "../ledger.ts";
import { pruneChanges } from "./index.ts";

const agentSetup = async () => {
  const fixture = await changeFixture();
  let at = "2030-01-01T09:00:00.000Z";
  const clock = {
    set: (iso: string) => {
      at = iso;
    },
  };
  const call = (tool: string, extra: Partial<AgentCall> = {}, connectionId = "conn1") =>
    d1Ledger(
      fixture.db,
      () => at,
      () => crypto.randomUUID(),
      { kind: "agent", clientId: "cli", name: "Helper", connectionId },
      { tool, summary: `${tool} summary`, ...extra },
    );
  return { ...fixture, clock, call };
};

describe("change log for agent calls", () => {
  it("records the connection, the tool and a summary on each call", async () => {
    const { call, latest } = await agentSetup();
    await call("update_transactions").setOverrides(["t1"], { notes: "trip" });
    expect(await latest()).toMatchObject({
      actor: { kind: "agent", connectionId: "conn1" },
      connectionId: "conn1",
      tool: "update_transactions",
      summary: "update_transactions summary",
      sessionId: expect.any(String),
    });
  });

  it("makes one batch per call, however many writes it makes", async () => {
    const { call, ledger } = await agentSetup();
    const one = call("update_transactions");
    await one.setOverrides(["t1"], { notes: "trip" });
    await one.setTransactionTags("t1", [(await one.createTag("Trip")).id]);
    await call("save_tag").createTag("Work");
    const page = await ledger.changes(null, 10);
    expect(page.batches.map((b) => b.tool)).toEqual(["save_tag", "update_transactions"]);
    expect(page.batches[1]?.rows.map((r) => r.field)).toEqual(
      expect.arrayContaining(["notes", "tag_ids", "*"]),
    );
  });

  it("keeps the agent as actor when a call applies a rule", async () => {
    const { call, latest } = await agentSetup();
    const save = call("save_rule");
    const rule = await save.createRule({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "c2" },
    });
    await save.applyRuleToExisting(rule.id, "2026-12-31");
    const batch = await latest();
    expect(batch?.actor.kind).toBe("agent");
    expect(batch?.rows.filter((r) => r.field === "category_id")).toHaveLength(2);
  });

  it("groups calls by the MCP session id", async () => {
    const { call, ledger, clock } = await agentSetup();
    await call("save_tag", { sessionId: "mcp-1" }).createTag("A");
    clock.set("2030-01-01T12:00:00.000Z");
    await call("save_tag", { sessionId: "mcp-1" }).createTag("B");
    await call("save_tag", { sessionId: "mcp-2" }).createTag("C");
    const sessions = (await ledger.changes(null, 10)).batches.map((b) => b.sessionId);
    expect(sessions).toEqual(["mcp-2", "mcp-1", "mcp-1"]);
  });

  it("groups writes on one connection no more than 30 minutes apart", async () => {
    const { call, ledger, clock } = await agentSetup();
    await call("save_tag").createTag("A");
    clock.set("2030-01-01T09:30:00.000Z");
    await call("save_tag").createTag("B");
    await call("save_tag", {}, "conn2").createTag("C");
    clock.set("2030-01-01T10:00:01.000Z");
    await call("save_tag").createTag("D");
    const [d, c, b, a] = (await ledger.changes(null, 10)).batches.map((x) => x.sessionId);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    expect(d).not.toBe(a);
    expect(d).not.toBe(c);
  });

  it("leaves app writes outside any session", async () => {
    const { ledger, latest } = await agentSetup();
    await ledger.createTag("App");
    const batch = await latest();
    expect(batch?.sessionId).toBeUndefined();
    expect(batch?.tool).toBeUndefined();
  });

  it("filters by connection, tool, session and time", async () => {
    const { call, ledger, clock } = await agentSetup();
    await call("save_tag", { sessionId: "s1" }).createTag("A");
    clock.set("2030-01-02T09:00:00.000Z");
    await call("update_transactions", { sessionId: "s2" }, "conn2").setOverrides(["t1"], {
      notes: "x",
    });
    await ledger.createTag("App");
    const tools = async (filter: Parameters<typeof ledger.changes>[2]) =>
      (await ledger.changes(null, 10, filter)).batches.map((b) => b.tool ?? "app");
    expect(await tools({ connection: "conn1" })).toEqual(["save_tag"]);
    expect(await tools({ connection: "app" })).toEqual(["app"]);
    expect(await tools({ tool: "update_transactions" })).toEqual(["update_transactions"]);
    expect(await tools({ sessionId: "s1" })).toEqual(["save_tag"]);
    expect(await tools({ from: "2030-01-02", connection: "conn2" })).toEqual([
      "update_transactions",
    ]);
    expect(await tools({ to: "2030-01-01" })).toEqual(["app", "save_tag"]);
  });

  it("undoes a session newest first and reports rows edited since", async () => {
    const { call, ledger, latest, db } = await agentSetup();
    const start = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 9 });
    await call("update_transactions", { sessionId: "s1" }).setOverrides(["t1", "t2"], {
      notes: "first",
    });
    await call("update_transactions", { sessionId: "s1" }).setOverrides(["t1"], {
      notes: "second",
    });
    const tag = await call("save_tag", { sessionId: "s1" }).createTag("Trip");
    await ledger.setOverride("t2", { notes: "mine" });
    const outcome = await ledger.undoSession("s1");
    if (outcome.kind !== "done") throw new Error(outcome.kind);
    expect(outcome.batches).toHaveLength(3);
    expect(outcome.skipped.every((r) => r.entityId === "t2")).toBe(true);
    expect(outcome.skipped).toContainEqual(expect.objectContaining({ field: "notes" }));
    const now = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 9 });
    expect(now.find((t) => t.id === "t1")?.notes).toBe(start.find((t) => t.id === "t1")?.notes);
    expect(now.find((t) => t.id === "t2")?.notes).toBe("mine");
    const tags = await db.prepare("SELECT id FROM tags WHERE id = ?").bind(tag.id).all();
    expect(tags.results).toEqual([]);
    expect((await latest())?.undoes).toBeDefined();
    expect((await ledger.undoSession("s1")).kind).toBe("undone");
    expect((await ledger.undoSession("nope")).kind).toBe("missing");
  });

  it("returns stale when every row of the session moved on", async () => {
    const { call, ledger } = await agentSetup();
    await call("update_transactions", { sessionId: "s1" }).setOverrides(["t1"], { notes: "a" });
    await ledger.setOverride("t1", { notes: "b" });
    expect((await ledger.undoSession("s1")).kind).toBe("stale");
  });

  it("prunes agent batches older than 12 months with their rows", async () => {
    const { call, db, ledger, clock } = await agentSetup();
    clock.set("2028-06-01T00:00:00.000Z");
    await call("save_tag", { sessionId: "old" }).createTag("Old");
    await db.batch(pruneChanges(db, "2030-01-01T00:00:00.000Z"));
    expect((await ledger.changes(null, 10, { sessionId: "old" })).batches).toEqual([]);
    const rows = await db.prepare("SELECT COUNT(*) AS n FROM change_rows").first<number>("n");
    expect(rows).toBe(0);
  });
  it("undoing a session leaves a write undone inside it undone", async () => {
    const { call, ledger, db, latest } = await agentSetup();
    await call("set_budget").setBudgetLine("2030-01", "c1", 40_000);
    const written = await latest();
    await call("undo_change").undoChange(written?.id ?? "", false);
    await call("set_budget").setBudgetLine("2030-01", "c2", 25_000);
    const sessionId = (await latest())?.sessionId ?? "";
    const outcome = await ledger.undoSession(sessionId);
    if (outcome.kind !== "done") throw new Error(outcome.kind);
    expect(outcome.batches).toHaveLength(1);
    const lines = (await db.prepare("SELECT category_id, planned_cents FROM budget_lines").all())
      .results;
    expect(lines.filter((l) => l.planned_cents)).toEqual([]);
  });
});
