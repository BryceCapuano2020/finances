import { describe, expect, it } from "vitest";
import { account } from "../insights/testkit.ts";
import { wealthTimeline } from "./timeline.ts";
import { netWorthView } from "./view.ts";

const TODAY = "2026-12-21";

describe("Wealth with nothing to show", () => {
  it("labels $0 once", () => {
    const { axis } = wealthTimeline([], [], TODAY, "1Y");
    expect(axis.ticks.map((t) => t.label)).toEqual(["$0"]);
  });

  it("has no change to show", () => {
    expect(netWorthView([], [], TODAY, "1Y").empty).toBe(true);
  });

  it("has a change to show once there is money, even when it nets to $0", () => {
    const cash = account({ id: "a", balanceCents: 5_000 });
    const loan = account({ id: "b", type: "loan", balanceCents: -5_000 });
    expect(netWorthView([], [cash, loan], TODAY, "1Y").empty).toBe(false);
  });
});
