import { describe, expect, it } from "vitest";
import type { RecurringStream } from "../domain.ts";
import { staleStreams } from "./stale-streams.ts";
import { emptySnapshot, stream, withSnapshot } from "./testkit.ts";

const snapshotWith = (over: RecurringStream) => withSnapshot({ recurring: [over] });

describe("staleStreams", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(staleStreams(emptySnapshot())).toEqual([]);
  });

  it("flags a stream last paid long ago with a future next date", () => {
    const [insight] = staleStreams(
      snapshotWith(
        stream({
          id: "s1",
          merchant: "Gym",
          lastDate: "2026-08-01",
          nextDate: "2027-01-01",
          amountCents: -4500,
        }),
      ),
    );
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

  it("does not flag exactly two periods", () => {
    const s = stream({ id: "s1", lastDate: "2026-10-16", nextDate: "2027-01-01" });
    expect(staleStreams(snapshotWith(s))).toEqual([]);
  });

  it("flags one day past two periods", () => {
    const s = stream({ id: "s1", lastDate: "2026-10-15", nextDate: "2027-01-01" });
    expect(staleStreams(snapshotWith(s))).toHaveLength(1);
  });

  it("uses the cadence period", () => {
    const s = stream({
      id: "s1",
      cadence: "weekly",
      lastDate: "2026-11-30",
      nextDate: "2026-12-20",
    });
    expect(staleStreams(snapshotWith(s))).toHaveLength(1);
  });

  it("does not flag a next date in the past", () => {
    const s = stream({ id: "s1", lastDate: "2026-06-01", nextDate: "2026-12-15" });
    expect(staleStreams(snapshotWith(s))).toEqual([]);
  });

  it("skips streams with missing dates", () => {
    const s = stream({ id: "s1", lastDate: null, nextDate: "2027-01-01" });
    expect(staleStreams(snapshotWith(s))).toEqual([]);
  });
});
