import { describe, expect, it } from "vitest";
import { movedCents } from "./moved.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

const row = (entityId: string, field: string, amountCents?: number): ChangeRow => ({
  entity: "transaction",
  entityId,
  field,
  before: null,
  after: "c2",
  ...(amountCents === undefined ? {} : { amountCents }),
});

const batch = (rows: ChangeRow[]): ChangeBatch => ({
  id: "b1",
  at: "2030-01-01T00:00:00Z",
  actor: { kind: "user" },
  rows,
});

describe("movedCents", () => {
  it("keeps the sign of a single transaction", () => {
    expect(movedCents(batch([row("t1", "category_id", -4_200)]))).toBe(-4_200);
    expect(movedCents(batch([row("t1", "category_id", 90_000)]))).toBe(90_000);
  });

  it("counts a transaction once however many fields changed", () => {
    expect(
      movedCents(batch([row("t1", "category_id", -4_200), row("t1", "reviewed", -4_200)])),
    ).toBe(-4_200);
  });

  it("adds the sizes of many transactions as money out when any is spending", () => {
    const rows = [row("t1", "category_id", -10_000), row("t2", "category_id", 5_000)];
    expect(movedCents(batch(rows))).toBe(-15_000);
  });

  it("keeps money in positive when every transaction is money in", () => {
    const rows = [row("t1", "category_id", 10_000), row("t2", "category_id", 5_000)];
    expect(movedCents(batch(rows))).toBe(15_000);
  });

  it("is null when no row has an amount", () => {
    expect(movedCents(batch([row("t1", "category_id")]))).toBeNull();
  });
});
