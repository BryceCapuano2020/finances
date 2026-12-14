import { describe, expect, it } from "vitest";
import { changeFixture } from "../../test/changes/fixture.ts";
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
});
