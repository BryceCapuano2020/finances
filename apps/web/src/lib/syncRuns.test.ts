import { type ChangeBatch, WHOLE_RECORD } from "@finances/core";
import { describe, expect, it } from "vitest";
import { isRunUndo, newestRunIds, runCounts, runView, type SyncRunView } from "./syncRuns.ts";

const tx = (id: string, field: string, before: unknown, after: unknown) => ({
  entity: "transaction" as const,
  entityId: id,
  field,
  before: before as never,
  after: after as never,
});

const batch = (over: Partial<ChangeBatch>): ChangeBatch => ({
  id: "b1",
  at: "2030-12-10T06:00:00Z",
  actor: { kind: "sync", source: "plaid" },
  rows: [],
  sessionId: "run1",
  connectionId: "item1",
  ...over,
});

describe("runCounts", () => {
  it("counts added, removed and updated rows", () => {
    const rows = [
      tx("a", WHOLE_RECORD, null, { amount: 1 }),
      tx("a", "category_id", null, "x"),
      tx("b", WHOLE_RECORD, { amount: 1 }, null),
      tx("c", "amount_cents", 100, 200),
      tx("c", "merchant", "a", "b"),
    ];
    expect(runCounts([batch({ rows })])).toEqual({ added: 1, updated: 1, removed: 1 });
  });
  it("prefers the counts a batch carries and sums batches", () => {
    const a = batch({ counts: { added: 3, updated: 1, removed: 0 } });
    const b = batch({ id: "b2", counts: { added: 2, updated: 0, removed: 4 } });
    expect(runCounts([a, b])).toEqual({ added: 5, updated: 1, removed: 4 });
  });
});

describe("runView", () => {
  const bankOf = (id: string) => (id === "item1" ? "Example Bank" : undefined);
  it("names the bank from the item and totals rows", () => {
    const b = batch({ counts: { added: 14, updated: 2, removed: 1 } });
    expect(runView("run1", [b], [b], bankOf)).toMatchObject({
      bank: "Example Bank",
      itemId: "item1",
      total: 17,
      undone: false,
    });
  });
  it("falls back to a generic name", () => {
    const { connectionId: _unused, ...b } = batch({});
    expect(runView("run1", [b], [b], bankOf).bank).toBe("Bank feed");
  });
  it("reads an undone run", () => {
    const b = batch({ undoneBy: "u1" });
    const undo: ChangeBatch = {
      id: "u1",
      at: "2030-12-10T09:45:00Z",
      actor: { kind: "user" },
      undoes: "b1",
      rows: [],
    };
    expect(runView("run1", [b], [b, undo], bankOf).undone).toBe(true);
  });
});

describe("newestRunIds", () => {
  const run = (id: string, itemId: string, at: string, undone = false): SyncRunView => ({
    id,
    itemId,
    bank: itemId,
    at,
    counts: { added: 0, updated: 0, removed: 0 },
    total: 0,
    undone,
    undoneTime: null,
  });
  it("keeps the newest live run per bank", () => {
    const ids = newestRunIds([
      run("a", "i1", "2030-12-10T06:00:00Z"),
      run("b", "i1", "2030-12-10T00:00:00Z"),
      run("c", "i2", "2030-12-09T00:00:00Z"),
    ]);
    expect([...ids].sort()).toEqual(["a", "c"]);
  });
  it("skips an undone run so the one before it is next", () => {
    const ids = newestRunIds([
      run("a", "i1", "2030-12-10T06:00:00Z", true),
      run("b", "i1", "2030-12-10T00:00:00Z"),
    ]);
    expect([...ids]).toEqual(["b"]);
  });
});

describe("isRunUndo", () => {
  it("spots the batch that reverses a run", () => {
    const run = batch({});
    const undo: ChangeBatch = {
      id: "u1",
      at: "x",
      actor: { kind: "user" },
      undoes: "b1",
      rows: [],
    };
    expect(isRunUndo(undo, [run, undo])).toBe(true);
    expect(isRunUndo(run, [run, undo])).toBe(false);
  });
});
