import { describe, expect, it } from "vitest";
import { entry, monthly, rows } from "../testkit/schedule.ts";
import { staleStreams } from "./stale-streams.ts";
import { emptySnapshot, withSnapshot } from "./testkit.ts";

const gym = entry({
  id: "s1",
  name: "Gym",
  amountCents: -4500,
  anchor: "2026-08-01",
  cadence: monthly(1),
});

const paidOn = (...dates: string[]) =>
  withSnapshot({ schedule: [gym], transactions: rows(dates, -4500, "Gym") });

describe("staleStreams", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(staleStreams(emptySnapshot())).toEqual([]);
  });

  it("flags a bill with missed dates since it was last paid", () => {
    const [insight] = staleStreams(paidOn("2026-08-01"));
    expect(insight?.key).toBe("data_hygiene:stale_stream:s1");
    expect(insight?.severity).toBe("warn");
    expect(insight?.title).toBe("Gym last paid 136 days ago");
    expect(insight?.label).toBe("Gym");
    expect(insight?.subjectIds).toEqual(["s1"]);
    expect(insight?.figures).toEqual([
      { label: "Last paid", value: "2026-08-01" },
      { label: "Next due", value: "2027-01-01" },
      { label: "Amount", cents: 4500 },
    ]);
  });

  it("does not flag one missed date", () => {
    expect(staleStreams(paidOn("2026-10-01", "2026-11-01"))).toEqual([]);
  });

  it("flags two missed dates", () => {
    expect(staleStreams(paidOn("2026-10-01"))).toHaveLength(1);
  });

  it("skips a bill that was never paid", () => {
    expect(staleStreams(paidOn())).toEqual([]);
  });
});
