import { describe, expect, it } from "vitest";
import { objectRows } from "./object.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

const row = (over: Partial<ChangeRow>): ChangeRow => ({
  entity: "goal",
  entityId: "g1",
  field: "target_cents",
  before: 1,
  after: 2,
  ...over,
});

const batch = (rows: ChangeRow[]): ChangeBatch => ({
  id: "b",
  at: "2030-01-01T00:00:00Z",
  actor: { kind: "user" },
  rows,
});

describe("objectRows", () => {
  it("keeps the rows of one goal", () => {
    const b = batch([row({}), row({ entityId: "g2" }), row({ entity: "account", entityId: "g1" })]);
    expect(objectRows(b, { kind: "goal", id: "g1" })).toEqual([row({})]);
  });

  it("keeps the transaction rows labelled with the merchant", () => {
    const tx = (label: string) =>
      row({ entity: "transaction", entityId: "t", field: "category_id", label });
    const b = batch([tx("Corner Market"), tx("Bus Line")]);
    expect(objectRows(b, { kind: "merchant", id: "Corner Market" })).toEqual([tx("Corner Market")]);
  });
});
