import { expect, it } from "vitest";
import { inverseRows } from "./inverse.ts";
import type { ChangeBatch } from "./types.ts";

it("swaps before and after and reverses the order", () => {
  const batch: ChangeBatch = {
    id: "b1",
    at: "2030-01-01T00:00:00Z",
    actor: { kind: "user" },
    rows: [
      { entity: "goal", entityId: "g1", field: "*", before: { name: "Trip" }, after: null },
      { entity: "transaction", entityId: "t1", field: "category_id", before: "c1", after: "c2" },
    ],
  };
  expect(inverseRows(batch)).toEqual([
    { entity: "transaction", entityId: "t1", field: "category_id", before: "c2", after: "c1" },
    { entity: "goal", entityId: "g1", field: "*", before: null, after: { name: "Trip" } },
  ]);
});
