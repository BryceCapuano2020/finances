import { describe, expect, it } from "vitest";
import { stream } from "../insights/testkit.ts";
import { liveStreams } from "./live.ts";

const monthly = (id: string, lastDate: string | null, nextDate: string | null) =>
  stream({ id, cadence: "monthly", lastDate, nextDate });

describe("liveStreams", () => {
  const today = "2030-12-10";

  it("keeps streams paid on time or one cycle late", () => {
    const ids = liveStreams(
      [monthly("current", "2030-12-01", "2031-01-01"), monthly("late", "2030-11-05", "2030-12-05")],
      today,
    ).map((s) => s.id);
    expect(ids).toEqual(["current", "late"]);
  });

  it("drops streams that missed two cycles even when the next date looks upcoming", () => {
    expect(liveStreams([monthly("old", "2030-01-15", "2031-01-15")], today)).toEqual([]);
    expect(liveStreams([monthly("two", "2030-10-01", "2030-11-01")], today)).toEqual([]);
  });

  it("scales the rule to the cadence", () => {
    const weekly = stream({
      id: "w",
      cadence: "weekly",
      lastDate: "2030-11-20",
      nextDate: "2030-11-27",
    });
    const annual = stream({
      id: "a",
      cadence: "annual",
      lastDate: "2029-12-20",
      nextDate: "2030-12-20",
    });
    expect(liveStreams([weekly, annual], today).map((s) => s.id)).toEqual(["a"]);
  });

  it("keeps streams with no payment history", () => {
    expect(liveStreams([monthly("new", null, "2030-12-20")], today)).toHaveLength(1);
  });
});
