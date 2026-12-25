import { describe, expect, it } from "vitest";
import { changeSummary, showValue } from "./summary.ts";
import type { ChangeRow, JsonValue } from "./types.ts";

const row = (field: string, before: JsonValue, after: JsonValue): ChangeRow => ({
  entity: "account",
  entityId: "plaid:a",
  field,
  before,
  after,
  label: "Roth IRA",
});
const said = (rows: ChangeRow[], day = "2030-12-05") =>
  changeSummary(
    { id: "b", at: "2030-12-05T12:00:00.000Z", actor: { kind: "user" }, rows },
    () => undefined,
    { day },
  );

describe("an account that was closed", () => {
  it("is named without its kind, with the day only when it is another one", () => {
    const rows = [row("closed_on", null, "2030-12-03")];
    expect(said(rows)).toMatchObject({ what: "Roth IRA", from: null, to: "Closed Dec 3" });
    expect(said(rows, "2030-12-03").to).toBe("Closed");
    expect(said(rows, "2031-01-02").to).toBe("Closed Dec 3, 2030");
  });
});

describe("values in a change", () => {
  it("shows no raw date and no None", () => {
    expect(showValue("target_date", "2030-12-03", () => undefined)).toBe("Dec 3");
    expect(showValue("reviewed_at", "2030-12-03T10:00:00.000Z", () => undefined)).toBe("Dec 3");
    expect(showValue("notes", null, () => undefined)).toBe("");
    expect(showValue("tag_ids", [], () => undefined)).toBe("");
  });

  it("says a value was removed and shows no empty from", () => {
    const note = (before: JsonValue, after: JsonValue): ChangeRow => ({
      ...row("official_name", before, after),
    });
    expect(said([note(null, "Example")])).toMatchObject({ from: null, to: "Example" });
    expect(said([note("Example", null)])).toMatchObject({ from: "Example", to: "Removed" });
  });
});
