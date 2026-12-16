import { describe, expect, it } from "vitest";
import type { ChangeBatch, ChangeRow } from "./types.ts";
import { isUndoable } from "./undoable.ts";

const row = (entity: ChangeRow["entity"]): ChangeRow => ({
  entity,
  entityId: "x",
  field: "name",
  before: "a",
  after: "b",
});

const batch = (entities: ChangeRow["entity"][], over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id: "b",
  at: "2030-01-01T00:00:00Z",
  actor: { kind: "user" },
  rows: entities.map(row),
  ...over,
});

describe("isUndoable", () => {
  it("allows an edit to a live object", () => {
    expect(isUndoable(batch(["category"]))).toBe(true);
  });

  it("refuses a bank feed batch", () => {
    expect(isUndoable(batch([], { counts: { added: 1, updated: 0, removed: 0 } }))).toBe(false);
  });

  it("refuses a batch that only touched a retired object", () => {
    expect(isUndoable(batch(["goal"]))).toBe(false);
    expect(isUndoable(batch(["goal", "goal"]))).toBe(false);
  });

  it("keeps a mixed batch undoable", () => {
    expect(isUndoable(batch(["goal", "category"]))).toBe(true);
  });
});
