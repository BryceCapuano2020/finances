import { describe, expect, it } from "vitest";
import { type Cadence, dueDates, type MonthDay } from "./index.ts";

const dates = (cadence: Cadence, anchor: string, from: string, to: string) =>
  dueDates({ cadence, anchor, endsOn: null }, from, to);

const DAYS: [MonthDay, MonthDay] = ["last", 15];

describe("dueDates", () => {
  it("steps weeks from the anchor in both directions", () => {
    expect(dates({ every: "week", interval: 4 }, "2026-12-04", "2026-11-01", "2027-01-01")).toEqual(
      ["2026-11-06", "2026-12-04", "2027-01-01"],
    );
  });

  it("clamps a day past the end of the month", () => {
    expect(
      dates({ every: "month", interval: 1, day: 31 }, "2026-01-31", "2026-01-01", "2026-03-31"),
    ).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });

  it("keeps a quarter's months", () => {
    expect(
      dates({ every: "month", interval: 3, day: 15 }, "2026-02-15", "2026-01-01", "2026-12-31"),
    ).toEqual(["2026-02-15", "2026-05-15", "2026-08-15", "2026-11-15"]);
  });

  it("gives both days of a half month", () => {
    expect(
      dates({ every: "half-month", days: DAYS }, "2026-02-15", "2026-02-01", "2026-02-28"),
    ).toEqual(["2026-02-15", "2026-02-28"]);
  });
});
