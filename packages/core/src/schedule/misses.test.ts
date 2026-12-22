import { describe, expect, it } from "vitest";
import { entryStatuses, proposeEdits, scheduleView, settle } from "./index.ts";
import { entry, monthly, rows } from "./testkit.ts";

const TODAY = "2026-12-10";
const rent = entry({
  name: "Elm Court",
  amountCents: -180_000,
  anchor: "2026-01-05",
  cadence: monthly(5),
});
const paid = (...months: string[]) =>
  rows(
    months.map((m) => `2026-${m}-05`),
    -180_000,
    "Elm Court",
  );
const late = (history: ReturnType<typeof paid>) =>
  settle([rent], history, "2026-01-01", "2026-12-31", TODAY)
    .filter((d) => d.status === "late")
    .map((d) => d.dueOn);
const next = (history: ReturnType<typeof paid>) =>
  entryStatuses([rent], history, TODAY).get(rent.id)?.nextDue;

describe("a miss with a later date paid", () => {
  const april = paid("01", "02", "04", "05", "06", "07", "08", "09", "10", "11", "12");

  it("clears from the status, next_due and Bills still to pay", () => {
    expect(late(april)).toEqual([]);
    expect(next(april)).not.toBe("2026-03-05");
    const view = scheduleView([rent], april, { from: "2026-03-01", to: "2026-03-31" }, TODAY);
    expect(JSON.stringify(view)).not.toContain('"late"');
  });

  it("still names the older of two unpaid months in a row", () => {
    const history = paid("01", "02", "04", "05", "06", "07", "08", "09", "10");
    expect(late(history)).toEqual(["2026-11-05", "2026-12-05"]);
    expect(next(history)).toBe("2026-11-05");
  });

  it("offers no end while payments keep coming", () => {
    const history = paid("01", "03", "05", "07", "09", "12");
    expect(late(history)).toEqual([]);
    expect(proposeEdits([rent], history, TODAY)).toEqual([]);
  });

  it("clears the first months never seen", () => {
    const history = paid("04", "05", "06", "07", "08", "09", "10", "11", "12");
    expect(late(history)).toEqual([]);
    expect(proposeEdits([rent], history, TODAY)).toEqual([]);
  });
});
