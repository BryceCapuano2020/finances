import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../test/builders.ts";
import { changeFixture } from "../../../test/changes/fixture.ts";

describe("undo", () => {
  it("marks both batches and refuses a second undo", async () => {
    const { ledger, latest, undoLatest } = await changeFixture();
    await ledger.setBudgetLine("2030-01", "c1", 40_000);
    const original = await latest();
    const outcome = await undoLatest();
    const undo = outcome.kind === "done" ? outcome.batch : undefined;
    expect(undo?.undoes).toBe(original?.id);
    expect(undo?.rows[0]).toMatchObject({ field: "*", after: null });
    const page = await ledger.changes(null, 50);
    expect(page.batches[1]?.undoneBy).toBe(undo?.id);
    expect((await ledger.undoChange(original?.id ?? "", false)).kind).toBe("undone");
    expect((await ledger.undoChange("nope", false)).kind).toBe("missing");
    await ledger.undoChange(undo?.id ?? "", false);
    const redone = await ledger.changes(null, 50);
    expect(redone.batches[2]?.undoneBy).toBeUndefined();
    expect(redone.batches[1]?.undoneBy).toBe(redone.batches[0]?.id);
  });

  it("refuses when a later change moved the same field", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.setBudgetLine("2030-01", "c1", 40_000);
    await ledger.setBudgetLine("2030-01", "c1", 45_000);
    const middle = await latest();
    await ledger.setBudgetLine("2030-01", "c1", 50_000);
    const outcome = await ledger.undoChange(middle?.id ?? "", false);
    expect(outcome).toEqual({
      kind: "stale",
      rows: [expect.objectContaining({ field: "planned_cents", before: 40_000, after: 45_000 })],
    });
  });

  it("restores the rows that did not move on and reports the ones that did", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.setOverrides(["t1", "t2"], { notes: "trip" });
    const both = await latest();
    await ledger.setOverride("t2", { notes: "work" });
    const preview = await ledger.undoChange(both?.id ?? "", true);
    expect(preview.kind === "preview" && new Set(preview.skipped.map((r) => r.entityId))).toEqual(
      new Set(["t2"]),
    );
    const outcome = await ledger.undoChange(both?.id ?? "", false);
    if (outcome.kind !== "done") throw new Error(outcome.kind);
    expect(outcome.skipped.every((r) => r.entityId === "t2")).toBe(true);
    expect(outcome.skipped).toContainEqual(
      expect.objectContaining({ field: "notes", after: "trip" }),
    );
    expect(new Set(outcome.batch.rows.map((r) => r.entityId))).toEqual(new Set(["t1"]));
    const notes = await ledger.transactions({ from: "2026-01-01", to: "2026-01-31", limit: 9 });
    expect(notes.find((t) => t.id === "t1")?.notes).toBe("");
    expect(notes.find((t) => t.id === "t2")?.notes).toBe("work");
    const redo = await ledger.undoChange(outcome.batch.id, false);
    expect(redo.kind).toBe("done");
    expect((await ledger.changes(null, 9)).batches.find((b) => b.id === both?.id)?.undoneBy).toBe(
      undefined,
    );
  });

  it("allows an undo when a later change touched another field", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.updateCategory("c1", { name: "Food" });
    const named = await latest();
    await ledger.updateCategory("c1", { emoji: "f" });
    expect((await ledger.undoChange(named?.id ?? "", false)).kind).toBe("done");
    expect((await ledger.snapshot("2026-01-01", "2026-01-31")).categories[0]).toMatchObject({
      name: "Groceries",
      emoji: "f",
    });
  });

  it("previews the inverse rows without writing", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.setBudgetLine("2030-01", "c1", 40_000);
    const batch = await latest();
    const outcome = await ledger.undoChange(batch?.id ?? "", true);
    expect(outcome).toEqual({
      kind: "preview",
      rows: [expect.objectContaining({ field: "*", before: expect.any(Object), after: null })],
      skipped: [],
    });
    expect((await ledger.changes(null, 50)).batches[0]?.undoneBy).toBeUndefined();
  });

  it("lets an agent undo and records the agent", async () => {
    const agent = { kind: "agent" as const, clientId: "client-1", name: "Helper" };
    const { ledger, latest, undoLatest } = await changeFixture(agent);
    await ledger.updateCategory("missing", { name: "x" });
    await ledger.createTag("Trip");
    expect((await latest())?.actor).toEqual(agent);
    await undoLatest();
    expect((await latest())?.actor).toEqual(agent);
  });

  it("refuses sync batches and counts added and updated rows", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", merchant: "Corner Market", amountCents: -6_000 }),
      makeTransaction({ id: "t3", merchant: "Bus Line", categoryId: "c1", date: "2026-01-12" }),
      makeTransaction({ id: "t9", merchant: "New Place" }),
    ]);
    await ledger.removeTransactions(["t2"]);
    await ledger.recordSync({
      source: "plaid",
      ok: true,
      counts: {},
      startedAt: "s",
      finishedAt: "f",
    });
    const batch = await latest();
    expect(batch).toMatchObject({
      actor: { kind: "sync", source: "plaid" },
      counts: { added: 1, updated: 1, removed: 1 },
      rows: [],
    });
    expect((await ledger.undoChange(batch?.id ?? "", false)).kind).toBe("sync");
    await ledger.recordSync({
      source: "plaid",
      ok: true,
      counts: {},
      startedAt: "s",
      finishedAt: "f",
    });
    expect((await ledger.changes(null, 50)).batches.filter((b) => b.counts)).toHaveLength(1);
  });

  it("pages newest first and prunes batches older than 12 months on sync", async () => {
    const { db, ledger } = await changeFixture();
    for (const cents of [1, 2, 3]) await ledger.setBudgetLine("2030-01", "c1", cents);
    const first = await ledger.changes(null, 2);
    expect(first.batches.map((b) => b.rows[0]?.after)).toEqual([3, 2]);
    const second = await ledger.changes(Number(first.next), 2);
    expect(second.batches).toHaveLength(1);
    expect(second.next).toBeNull();
    await db
      .prepare(
        "UPDATE change_batches SET at = '2028-12-31T00:00:00Z' WHERE seq = (SELECT MIN(seq) FROM change_batches)",
      )
      .run();
    await ledger.recordSync({
      source: "plaid",
      ok: true,
      counts: {},
      startedAt: "s",
      finishedAt: "f",
    });
    expect((await ledger.changes(null, 50)).batches).toHaveLength(2);
    const orphans = await db
      .prepare(
        "SELECT COUNT(*) AS n FROM change_rows WHERE batch_id NOT IN (SELECT id FROM change_batches)",
      )
      .first<{ n: number }>();
    expect(orphans?.n).toBe(0);
  });
});
