import { describe, expect, it } from "vitest";
import { laterChange } from "./later.ts";
import { type ChangeBatch, type ChangeRow, WHOLE_RECORD } from "./types.ts";

const row = (entityId: string, field: string): ChangeRow => ({
  entity: "account",
  entityId,
  field,
  before: null,
  after: "x",
});

const batch = (id: string, rows: ChangeRow[], over: Partial<ChangeBatch> = {}): ChangeBatch => ({
  id,
  at: "2030-01-02T12:00:00.000Z",
  actor: { kind: "user" },
  rows,
  ...over,
});

describe("laterChange", () => {
  const first = batch("first", [row("a", "closed_on")]);
  const other = batch("other", [row("b", "closed_on")]);
  const second = batch("second", [row("a", "closed_on")]);
  const third = batch("third", [row("a", WHOLE_RECORD)]);

  it("names the newest later change to the same field", () => {
    const found = laterChange([first], [third, second, other, first]);
    expect(found?.batch.id).toBe("third");
    expect(laterChange([first], [second, other, first])?.batch.id).toBe("second");
  });

  it("finds nothing among older, undone or unrelated changes", () => {
    expect(laterChange([second], [second, first])).toBeNull();
    expect(laterChange([first], [other, first])).toBeNull();
    expect(laterChange([first], [{ ...second, undoneBy: "u" }, first])).toBeNull();
    expect(laterChange([first], [{ ...second, undoes: "z" }, first])).toBeNull();
  });
});
