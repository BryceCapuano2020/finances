import { describe, expect, it } from "vitest";
import { changeSummary } from "./summary.ts";
import type { ChangeRow } from "./types.ts";
import { visibleRows } from "./visible.ts";

const row = (field: string, before: ChangeRow["before"], after: ChangeRow["after"]): ChangeRow => ({
  entity: "transaction",
  entityId: "t1",
  field,
  before,
  after,
  label: "Corner Market",
});

const firstEdit = [
  row("transaction_id", null, "t1"),
  row("category_override", null, 0),
  row("notes", null, "weekly shop"),
];

describe("visibleRows", () => {
  it("drops key and override flag fields of a first edit", () => {
    expect(visibleRows(firstEdit).map((r) => r.field)).toEqual(["notes"]);
  });

  it("drops fields that did not change", () => {
    expect(
      visibleRows([row("notes", "a", "a"), row("reviewed", 0, 1)]).map((r) => r.field),
    ).toEqual(["reviewed"]);
  });

  it("keeps whole record rows", () => {
    const whole = { ...row("*", null, { merchant: "X" }) };
    expect(visibleRows([whole])).toEqual([whole]);
  });
});

describe("changeSummary on a first edit", () => {
  it("lists only the field the user changed", () => {
    const batch = { id: "b", at: "2030-01-01T00:00:00Z", actor: { kind: "user" as const } };
    expect(changeSummary({ ...batch, rows: firstEdit })).toEqual({
      what: "Corner Market",
      field: "Notes",
      from: "None",
      to: "weekly shop",
    });
  });
});
