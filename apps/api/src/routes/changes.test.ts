import { describe, expect, it } from "vitest";
import { changeFixture } from "../../test/changes/fixture.ts";
import { fakeApply, SYNC_ACTOR } from "../../test/sync/sync-command.ts";
import { captureEvents } from "../../test/telemetry.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const fixture = await changeFixture();
  const app = ledgerRoutes(() => fixture.ledger);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  return { ...fixture, send };
};

describe("change routes", () => {
  it("lists batches newest first with a cursor", async () => {
    const { send } = await setup();
    for (const cents of [100, 200])
      await send("PUT", "/budget/2030-01/c1", { plannedCents: cents });
    const first = await send("GET", "/changes?limit=1");
    expect(first.status).toBe(200);
    expect(first.body.batches[0].rows[0]).toMatchObject({
      field: "planned_cents",
      before: 100,
      after: 200,
    });
    const second = await send("GET", `/changes?limit=1&before=${first.body.next}`);
    expect(second.body.batches[0].rows[0]).toMatchObject({ field: "*", before: null });
    expect((await send("GET", "/changes?limit=0")).status).toBe(400);
    expect((await send("GET", "/changes?before=x")).status).toBe(400);
  });

  it("filters batches to one goal", async () => {
    const { send } = await setup();
    const first = (await send("POST", "/goals", { name: "Trip fund", targetCents: 240_000 })).body;
    const second = (await send("POST", "/goals", { name: "Laptop", targetCents: 90_000 })).body;
    await send("PATCH", `/goals/${first.id}`, { name: "Trip fund", targetCents: 250_000 });
    const mine = await send("GET", `/changes?object=goal&id=${first.id}`);
    expect(mine.status).toBe(200);
    expect(mine.body.batches).toHaveLength(2);
    for (const batch of mine.body.batches)
      expect(batch.rows.every((r: { entityId: string }) => r.entityId === first.id)).toBe(true);
    const other = await send("GET", `/changes?object=goal&id=${second.id}`);
    expect(other.body.batches).toHaveLength(1);
  });

  it("filters batches to one category by its plan edits", async () => {
    const { send } = await setup();
    await send("PUT", "/budget/2030-01/c1", { plannedCents: 100 });
    await send("PUT", "/budget/2030-01/c2", { plannedCents: 300 });
    const mine = await send("GET", "/changes?object=category&id=c1");
    expect(mine.body.batches).toHaveLength(1);
    expect(mine.body.batches[0].rows).toHaveLength(1);
    expect(mine.body.batches[0].rows[0]).toMatchObject({ entity: "budget_line" });
    expect((await send("GET", "/changes?object=category&id=none")).body.batches).toHaveLength(0);
  });

  it("filters batches to one merchant by the transactions it touched", async () => {
    const { send } = await setup();
    await send("PATCH", "/transactions/t1", { categoryId: "c2" });
    await send("PATCH", "/transactions/t3", { categoryId: "c2" });
    const market = await send("GET", "/changes?object=merchant&id=Corner%20Market");
    expect(market.body.batches).toHaveLength(1);
    expect(market.body.batches[0].rows[0]).toMatchObject({
      entityId: "t1",
      label: "Corner Market",
    });
    const none = await send("GET", "/changes?object=merchant&id=Nobody");
    expect(none.body.batches).toEqual([]);
  });

  it("leaves sync batches out of an object history", async () => {
    const { send, ledger } = await setup();
    await ledger.run(
      fakeApply,
      { rows: [{ id: "t1", amount: -1_111, merchant: "Corner Market" }] },
      { actor: SYNC_ACTOR },
    );
    await send("PATCH", "/transactions/t1", { categoryId: "c2" });
    const all = await send("GET", "/changes");
    expect(all.body.batches.map((b: any) => b.actor.kind)).toContain("sync");
    const market = await send("GET", "/changes?object=merchant&id=Corner%20Market");
    expect(market.body.batches).toHaveLength(1);
    expect(market.body.batches[0].actor.kind).not.toBe("sync");
  });

  it("rejects an object filter without a known kind and an id", async () => {
    const { send } = await setup();
    expect((await send("GET", "/changes?object=goal")).status).toBe(400);
    expect((await send("GET", "/changes?id=x")).status).toBe(400);
    expect((await send("GET", "/changes?object=planet&id=x")).status).toBe(400);
  });

  it("previews, undoes and refuses a second undo", async () => {
    const { send, ledger } = await setup();
    const goal = (await send("POST", "/goals", { name: "Trip fund", targetCents: 240_000 })).body;
    await send("DELETE", `/goals/${goal.id}`);
    const id = (await send("GET", "/changes")).body.batches[0].id;
    const preview = await send("POST", `/changes/${id}/undo?dryRun=1`);
    expect(preview.body.rows[0]).toMatchObject({ field: "*", before: null });
    expect((await ledger.snapshot("2030-01-01", "2030-01-31")).goals).toEqual([]);
    const undone = await send("POST", `/changes/${id}/undo`);
    expect(undone.status).toBe(200);
    expect(undone.body.undoes).toBe(id);
    expect((await ledger.snapshot("2030-01-01", "2030-01-31")).goals[0]?.id).toBe(goal.id);
    expect((await send("POST", `/changes/${id}/undo`)).status).toBe(409);
    expect((await send("POST", "/changes/nope/undo")).status).toBe(404);
  });

  it("refuses a stale undo with the rows that moved on", async () => {
    const { send } = await setup();
    await send("PUT", "/budget/2030-01/c1", { plannedCents: 100 });
    const id = (await send("GET", "/changes")).body.batches[0].id;
    await send("PUT", "/budget/2030-01/c1", { plannedCents: 200 });
    const res = await send("POST", `/changes/${id}/undo`);
    expect(res.status).toBe(409);
    expect(res.body.rows).toHaveLength(1);
  });

  it("undoes what has not moved on and reports the skipped rows", async () => {
    const { send, ledger } = await setup();
    await ledger.setOverrides(["t1", "t2"], { notes: "trip" });
    const id = (await send("GET", "/changes")).body.batches[0].id;
    await ledger.setOverride("t2", { notes: "work" });
    const preview = await send("POST", `/changes/${id}/undo?dryRun=1`);
    expect(preview.body.skipped.length).toBeGreaterThan(0);
    const res = await send("POST", `/changes/${id}/undo`);
    expect(res.status).toBe(200);
    expect(res.body.undoes).toBe(id);
    expect(res.body.skipped.every((r: { entityId: string }) => r.entityId === "t2")).toBe(true);
  });

  it("filters the log and undoes an agent session", async () => {
    const { send, db } = await setup();
    const agent = (sessionId: string, tool: string) =>
      d1Ledger(
        db,
        () => "2030-01-01T09:00:00Z",
        () => crypto.randomUUID(),
        { kind: "agent", clientId: "cli", name: "Helper", connectionId: "conn1" },
        { tool, summary: `${tool} summary`, sessionId },
      );
    await agent("s1", "save_tag").createTag("Trip");
    await agent("s1", "update_transactions").setOverrides(["t1"], { notes: "trip" });
    await send("PUT", "/budget/2030-01/c1", { plannedCents: 100 });
    const listed = await send(
      "GET",
      "/changes?connection=conn1&tool=save_tag&from=2030-01-01&to=2030-01-01",
    );
    expect(listed.body.batches).toEqual([
      expect.objectContaining({
        tool: "save_tag",
        sessionId: "s1",
        connectionId: "conn1",
        summary: "save_tag summary",
      }),
    ]);
    expect((await send("GET", "/changes?connection=app")).body.batches).toHaveLength(1);
    expect((await send("GET", "/changes?session=s1")).body.batches).toHaveLength(2);
    expect((await send("GET", "/changes?from=June")).status).toBe(400);
    const undone = await send("POST", "/changes/sessions/s1/undo");
    expect(undone.status).toBe(200);
    expect(undone.body.batches).toHaveLength(2);
    expect(undone.body.skipped).toEqual([]);
    expect((await send("POST", "/changes/sessions/s1/undo")).status).toBe(409);
    expect((await send("POST", "/changes/sessions/nope/undo")).status).toBe(404);
  });

  it("undoes a group in one batch and refuses a second press", async () => {
    const { send, ledger } = await setup();
    for (const cents of [100, 200, 300, 400])
      await send("PUT", "/budget/2030-01/c1", { plannedCents: cents });
    const before = (await send("GET", "/changes")).body.batches;
    const ids = before.slice(0, 3).map((b: { id: string }) => b.id);
    const res = await send("POST", "/changes/group/undo", { ids });
    expect(res.status).toBe(200);
    expect(res.body.rows).toEqual([
      expect.objectContaining({ field: "planned_cents", before: 400, after: 100 }),
    ]);
    const after = (await send("GET", "/changes")).body.batches;
    expect(after).toHaveLength(5);
    expect(
      after.slice(1).filter((b: { undoneBy?: string }) => b.undoneBy === res.body.id),
    ).toHaveLength(3);
    expect((await send("POST", "/changes/group/undo", { ids })).status).toBe(409);
    expect((await ledger.changes(null, 50)).batches.filter((b) => b.undoes)).toHaveLength(1);
  });

  it("redoes a whole group when its undo is undone", async () => {
    const { send } = await setup();
    for (const cents of [100, 200, 300, 400])
      await send("PUT", "/budget/2030-01/c1", { plannedCents: cents });
    const ids = (await send("GET", "/changes")).body.batches
      .slice(0, 3)
      .map((b: { id: string }) => b.id);
    const undo = await send("POST", "/changes/group/undo", { ids });
    const redo = await send("POST", `/changes/${undo.body.id}/undo`);
    expect(redo.status).toBe(200);
    expect(redo.body.rows).toEqual([
      expect.objectContaining({ field: "planned_cents", before: 100, after: 400 }),
    ]);
    const log = (await send("GET", "/changes")).body.batches;
    for (const id of ids)
      expect(log.find((b: { id: string }) => b.id === id).undoneBy).toBeUndefined();
    expect(log.find((b: { id: string }) => b.id === undo.body.id).undoneBy).toBe(redo.body.id);
  });

  it("rejects a malformed or unknown group", async () => {
    const { send } = await setup();
    expect((await send("POST", "/changes/group/undo", { ids: "x" })).status).toBe(400);
    expect((await send("POST", "/changes/group/undo", { ids: [] })).status).toBe(400);
    expect((await send("POST", "/changes/group/undo", { ids: ["nope", "none"] })).status).toBe(404);
  });

  it("refuses to undo a sync batch", async () => {
    const { send, ledger } = await setup();
    await ledger.removeTransactions(["t1"]);
    await ledger.recordSync({
      source: "plaid",
      ok: true,
      counts: {},
      startedAt: "s",
      finishedAt: "f",
    });
    const id = (await send("GET", "/changes")).body.batches[0].id;
    expect((await send("POST", `/changes/${id}/undo`)).status).toBe(400);
  });

  it("logs a rule apply with the rule as actor", async () => {
    const { send } = await setup();
    const rule = (
      await send("POST", "/rules", {
        criteria: { merchant: { op: "eq", value: "Corner Market" } },
        actions: { setCategoryId: "c2" },
      })
    ).body;
    await send("POST", "/rules/apply", { today: "2026-06-01", ruleId: rule.id });
    const batch = (await send("GET", "/changes")).body.batches[0];
    expect(batch.actor).toEqual({ kind: "rule", ruleId: rule.id, name: "Corner Market" });
    expect(batch.rows.filter((r: { field: string }) => r.field === "category_id")).toHaveLength(2);
    await send("POST", "/rules/apply", { today: "2026-06-01" });
  });

  it("logs undo.batch with the row count on a real undo", async () => {
    const { send, ledger } = await setup();
    const goal = (await send("POST", "/goals", { name: "Trip fund", targetCents: 240_000 })).body;
    await send("DELETE", `/goals/${goal.id}`);
    const id = (await send("GET", "/changes")).body.batches[0].id;
    const env = {};
    const events = captureEvents(env);
    const app = ledgerRoutes(() => ledger);
    await app.request(`/changes/${id}/undo?dryRun=1`, { method: "POST" }, env);
    await app.request(`/changes/${id}/undo`, { method: "POST" }, env);
    expect(events).toEqual([
      { event: "undo.batch", traceId: "trace-test-0001", kind: "change", rows: expect.any(Number) },
    ]);
  });

  it("logs undo.batch with kind group on a group undo", async () => {
    const { send, ledger } = await setup();
    for (const cents of [100, 200, 300])
      await send("PUT", "/budget/2030-01/c1", { plannedCents: cents });
    const ids = (await send("GET", "/changes")).body.batches
      .slice(0, 2)
      .map((b: { id: string }) => b.id);
    const env = {};
    const events = captureEvents(env);
    await ledgerRoutes(() => ledger).request(
      "/changes/group/undo",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids }),
      },
      env,
    );
    expect(events).toEqual([
      { event: "undo.batch", traceId: "trace-test-0001", kind: "group", rows: 1 },
    ]);
  });
});
