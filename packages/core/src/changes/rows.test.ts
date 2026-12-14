import { describe, expect, it } from "vitest";
import { changedFields, fieldRows, isStale } from "./rows.ts";

const goal = { id: "g1", name: "Trip", target_cents: 240_000 };

describe("fieldRows", () => {
  it("lists one row per changed field", () => {
    expect(fieldRows("goal", "g1", goal, { ...goal, target_cents: 300_000 })).toEqual([
      { entity: "goal", entityId: "g1", field: "target_cents", before: 240_000, after: 300_000 },
    ]);
  });

  it("keeps a create or delete as one whole record row", () => {
    expect(fieldRows("goal", "g1", goal, null)).toEqual([
      { entity: "goal", entityId: "g1", field: "*", before: goal, after: null },
    ]);
    expect(fieldRows("goal", "g1", null, goal)[0]).toMatchObject({ before: null, after: goal });
  });

  it("shows a partial record as fields when asked", () => {
    const rows = fieldRows("transaction", "t1", null, { category_id: "c2", notes: null }, true);
    expect(rows).toEqual([
      { entity: "transaction", entityId: "t1", field: "category_id", before: null, after: "c2" },
    ]);
  });

  it("compares arrays by value", () => {
    expect(fieldRows("transaction", "t1", { tag_ids: ["a"] }, { tag_ids: ["a"] })).toEqual([]);
  });
});

describe("changedFields", () => {
  it("names every field of a whole record change", () => {
    expect(changedFields(null, { id: "g1", name: "Trip" })).toEqual(["id", "name"]);
  });
});

describe("isStale", () => {
  const after = { ...goal, name: "Trip fund" };

  it("is fresh when the changed fields still hold the after value", () => {
    expect(isStale(goal, after, { ...after, target_cents: 1 })).toBe(false);
  });

  it("is stale when a changed field moved on", () => {
    expect(isStale(goal, after, { ...after, name: "Beach" })).toBe(true);
  });

  it("is stale when the row appeared or vanished", () => {
    expect(isStale(goal, after, null)).toBe(true);
    expect(isStale(goal, null, goal)).toBe(true);
    expect(isStale(goal, null, null)).toBe(false);
  });
});
