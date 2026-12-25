import { type ChangeBatch, WHOLE_RECORD } from "@finances/core";
import { describe, expect, it } from "vitest";
import { newestRunIds, runView, type SyncRunView } from "./syncRuns.ts";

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

describe("run counts", () => {
  const runCounts = (batches: ChangeBatch[]) =>
    runView("run1", batches, batches, () => undefined).counts;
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
  it("reads a run as undone once one Undo reverted it, even if a batch had nothing left", () => {
    const undoneBatch = batch({ undoneBy: "u1" });
    const keptBatch = batch({ id: "b2" });
    const both = [undoneBatch, keptBatch];
    expect(runView("run1", both, both, bankOf).undone).toBe(true);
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
    key: id,
    itemId,
    bank: itemId,
    at,
    counts: { added: 0, updated: 0, removed: 0 },
    total: 0,
    undone,
    linked: null,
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

describe("a link made again after Undo", () => {
  const bankOf = () => "Example Bank";
  const old = batch({ id: "old", sessionId: "link:item1", undoneBy: "u" });
  const undo: ChangeBatch = {
    id: "u",
    at: "2030-12-10T09:00:00Z",
    actor: { kind: "user" },
    undoes: "old",
    rows: [],
  };
  const again = batch({ id: "new", sessionId: "link:item1", at: "2030-12-10T10:00:00Z" });
  const all = [again, undo, old];

  it("offers Undo for the new link and reads the old one as undone", () => {
    const before = runView("link:item1", [old], all, bankOf);
    const after = runView("link:item1", [again], all, bankOf);
    expect([before.undone, after.undone]).toEqual([true, false]);
    expect(newestRunIds([after, before]).has(after.key)).toBe(true);
    expect(newestRunIds([after, before]).has(before.key)).toBe(false);
  });
});
