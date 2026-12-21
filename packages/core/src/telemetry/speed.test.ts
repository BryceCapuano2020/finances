import { describe, expect, it } from "vitest";
import { MIN_SAMPLES, speedFindings } from "./speed.ts";

describe("speedFindings", () => {
  const enough = MIN_SAMPLES;

  it.each([
    ["over its limit", { action: "review.confirm", p75: 140.4, samples: enough }, "over", 140],
    ["at its limit", { action: "review.confirm", p75: 100, samples: enough }, "under", 100],
    ["under its limit", { action: "nav.route", p75: 250, samples: enough }, "under", 250],
    ["a data swap over 200", { action: "review.undo", p75: 201, samples: enough }, "over", 201],
  ])("puts an action %s in the right list", (_, row, list, p75Ms) => {
    const found = speedFindings([row]);
    expect(found[list as "over" | "under"]).toEqual([
      expect.objectContaining({ action: row.action, p75Ms, samples: enough }),
    ]);
  });

  it("gives each finding its tier limit", () => {
    const { over } = speedFindings([{ action: "nav.route", p75: 900, samples: enough }]);
    expect(over[0]?.limitMs).toBe(300);
  });

  it("skips an action with too few samples to judge", () => {
    expect(speedFindings([{ action: "review.confirm", p75: 900, samples: enough - 1 }])).toEqual({
      over: [],
      under: [],
    });
  });

  it("skips a name that is not a known action", () => {
    expect(speedFindings([{ action: "made.up", p75: 900, samples: enough }])).toEqual({
      over: [],
      under: [],
    });
  });

  it("lists the slowest action first", () => {
    const { over } = speedFindings([
      { action: "review.confirm", p75: 120, samples: enough },
      { action: "search.open", p75: 400, samples: enough },
    ]);
    expect(over.map((f) => f.action)).toEqual(["search.open", "review.confirm"]);
  });
});
