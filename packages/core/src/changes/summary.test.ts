import { describe, expect, it } from "vitest";
import { changeSummary } from "./summary.ts";
import type { ChangeBatch, ChangeRow, JsonValue } from "./types.ts";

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
const nameOf = (field: string, value: unknown) =>
  field === "value_json" ? (value === "true" ? "Yes" : "No") : name(field, value);
const flags = (field: string, value: unknown) =>
  field === "reviewed" ? (value ? "Yes" : "No") : name(field, value);

describe("changeSummary", () => {
  it("names one item with its from and to", () => {
    expect(changeSummary(batch([recategorized("t1", "Corner Market")]), name)).toEqual({
      what: "Corner Market",
      field: "Category",
      from: "Groceries",
      to: "Household",
    });
  });

  it("says a deleted charge was deleted beside its tombstone", () => {
    const whole = (entityId: string, before: JsonValue, after: JsonValue): ChangeRow => ({
      entity: "transaction",
      entityId,
      field: "*",
      before,
      after,
      label: "Corner Market",
    });
    const rows = [whole("removed:t1", null, {}), whole("t1", {}, null)];
    expect(changeSummary(batch(rows), name)).toMatchObject({
      what: "Corner Market",
      to: "Deleted",
    });
  });

  it("counts items when many share one change", () => {
    const rows = [recategorized("t1", "A"), recategorized("t2", "B")];
    expect(changeSummary(batch(rows), name)).toEqual({
      what: "2 rows",
      field: "Category",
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
      what: "Budget Groceries",
      field: "Planned",
      from: "$400",
      to: "$450",
    });
    expect(changeSummary(batch([{ ...row, after: 45_050 }]), undefined, { cents: true })).toEqual({
      what: "Budget Groceries",
      field: "Planned",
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
      field: null,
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
    expect(changeSummary(batch(rows))).toEqual({
      what: "Goal B",
      field: "Name, Target",
      from: null,
      to: "Edited",
    });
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
      field: null,
      from: null,
      to: "14 added, 2 updated",
    });
  });

  const edit = (id: string, field: string, before: JsonValue, after: JsonValue): ChangeRow => ({
    entity: "transaction",
    entityId: id,
    field,
    before,
    after,
    label: "Corner Market",
  });

  it("names a flipped flag", () => {
    expect(changeSummary(batch([edit("t1", "reviewed", 0, 1)]), flags)).toMatchObject({
      what: "Corner Market",
      field: "Reviewed",
      from: "No",
      to: "Yes",
    });
  });

  it("names the field once for many rows", () => {
    const rows = [edit("t1", "category_id", "c1", "c2"), edit("t2", "category_id", "c1", "c2")];
    expect(changeSummary(batch(rows), name)).toEqual({
      what: "2 rows",
      field: "Category",
      from: "Groceries",
      to: "Household",
    });
  });

  it("leaves the field null for settings", () => {
    const row: ChangeRow = {
      entity: "setting",
      entityId: "preference:whole_dollars",
      field: "value_json",
      before: "true",
      after: "false",
      label: "Whole dollars",
    };
    expect(changeSummary(batch([row]), nameOf)).toMatchObject({
      field: null,
      from: "Yes",
      to: "No",
    });
  });

  it("lists up to three fields in first-seen order, then the rest", () => {
    const fields = ["notes", "category_id", "reviewed", "hidden", "pending"];
    const rows = fields.map((f) => edit("t1", f, 0, 1));
    expect(changeSummary(batch(rows)).field).toBe("Notes, Category, Reviewed +2");
    expect(changeSummary(batch(rows.slice(0, 3))).field).toBe("Notes, Category, Reviewed");
    expect(changeSummary(batch(rows)).to).toBe("Edited");
  });

  it("lists one field whose values differ across rows", () => {
    const rows = [edit("t1", "category_id", "c1", "c2"), edit("t2", "category_id", "c3", "c4")];
    expect(changeSummary(batch(rows))).toEqual({
      what: "2 rows",
      field: "Category",
      from: null,
      to: "Edited",
    });
  });

  it("ignores whole-record rows in the field list", () => {
    const whole = (id: string, before: JsonValue, after: JsonValue): ChangeRow => ({
      ...edit(id, "*", before, after),
    });
    const rows = [
      whole("t1", null, { merchant: "A" }),
      whole("t2", { merchant: "B" }, null),
      edit("t3", "reviewed", 0, 1),
    ];
    expect(changeSummary(batch(rows))).toEqual({
      what: "3 rows",
      field: "Reviewed",
      from: null,
      to: "Edited",
    });
  });
});
