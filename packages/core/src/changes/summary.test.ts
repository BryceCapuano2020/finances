import { describe, expect, it } from "vitest";
import { changeSummary } from "./summary.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";

const batch = (rows: ChangeRow[], over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id: "b1",
  at: "2030-01-01T00:00:00Z",
  actor: { kind: "user" },
  rows,
  ...over,
});

const recategorized = (id: string, label: string): ChangeRow => ({
  entity: "transaction",
  entityId: id,
  field: "category_id",
  before: "c1",
  after: "c2",
  label,
});

const names: Record<string, string> = { c1: "Groceries", c2: "Household" };
const name = (_field: string, value: unknown) => names[String(value)];

describe("changeSummary", () => {
  it("names one item with its from and to", () => {
    expect(changeSummary(batch([recategorized("t1", "Corner Market")]), name)).toEqual({
      what: "Corner Market",
      from: "Groceries",
      to: "Household",
    });
  });

  it("counts items when many share one change", () => {
    const rows = [recategorized("t1", "A"), recategorized("t2", "B")];
    expect(changeSummary(batch(rows), name)).toEqual({
      what: "2 rows",
      from: "Groceries",
      to: "Household",
    });
  });

  it("formats cents and prefixes the entity", () => {
    const row: ChangeRow = {
      entity: "budget_line",
      entityId: "2030-01|c1",
      field: "planned_cents",
      before: 40_000,
      after: 45_000,
      label: "Groceries",
    };
    expect(changeSummary(batch([row]))).toEqual({
      what: "Plan Groceries",
      from: "$400",
      to: "$450",
    });
    expect(changeSummary(batch([{ ...row, after: 45_050 }]), undefined, { cents: true })).toEqual({
      what: "Plan Groceries",
      from: "$400.00",
      to: "$450.50",
    });
  });

  it("marks deletes and creates", () => {
    const goal = { name: "Trip fund" };
    const del: ChangeRow = {
      entity: "goal",
      entityId: "g1",
      field: "*",
      before: goal,
      after: null,
      label: "Trip fund",
    };
    expect(changeSummary(batch([del]))).toEqual({
      what: "Goal Trip fund",
      from: null,
      to: "Deleted",
    });
    expect(changeSummary(batch([{ ...del, before: null, after: goal }])).to).toBe("Created");
  });

  it("says Edited when fields differ", () => {
    const rows: ChangeRow[] = [
      { entity: "goal", entityId: "g1", field: "name", before: "A", after: "B", label: "B" },
      { entity: "goal", entityId: "g1", field: "target_cents", before: 1, after: 2, label: "B" },
    ];
    expect(changeSummary(batch(rows))).toEqual({ what: "Goal B", from: null, to: "Edited" });
  });

  it("leaves out zero sync counts", () => {
    const sync = batch([], {
      actor: { kind: "sync", source: "plaid" },
      counts: { added: 200, updated: 0, removed: 0 },
    });
    expect(changeSummary(sync).to).toBe("200 added");
  });

  it("gives sync counts", () => {
    const sync = batch([], {
      actor: { kind: "sync", source: "plaid" },
      counts: { added: 14, updated: 2, removed: 0 },
    });
    expect(changeSummary(sync)).toEqual({
      what: "Bank feed",
      from: null,
      to: "14 added, 2 updated",
    });
  });
});
