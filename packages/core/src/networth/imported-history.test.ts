import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { IMPORTED_SWITCH, IMPORTED_TODAY, importedHistory } from "../testkit/imported-history.ts";
import { netWorthSeries } from "./index.ts";
import { wealthTimeline } from "./timeline.ts";
import { netWorthView } from "./view.ts";

const { accounts, balances } = importedHistory();
// The call the /net-worth route makes.
const points = netWorthSeries(
  { accounts, balances, transactions: [] },
  "2000-01-01",
  IMPORTED_TODAY,
  { backfill: true, liveEnd: true },
);
const timeline = wealthTimeline(points, accounts, IMPORTED_TODAY, "ALL");
const on = (date: string) => timeline.days.find((d) => d.date === date);

describe("imported totals from the /net-worth series", () => {
  it("has no split before accounts begin, and no Other", () => {
    expect(timeline.days[timeline.splitFrom ?? -1]?.date).toBe(IMPORTED_SWITCH);
    expect(timeline.bands).toEqual(["cash", "investments", "debt"]);
    expect(on(addDays(IMPORTED_SWITCH, -1))).toMatchObject({
      split: false,
      otherCents: 0,
      netWorthCents: 2_728_000 - 418_000,
    });
  });

  it("counts the day both kinds exist once", () => {
    expect(on(IMPORTED_SWITCH)).toMatchObject({
      split: true,
      cashCents: 910_000,
      investmentsCents: 1_840_000,
      otherCents: 0,
      debtCents: -490_000,
      netWorthCents: 2_260_000,
    });
  });

  it("keeps the headline and change figures", () => {
    expect(netWorthView(points, accounts, IMPORTED_TODAY, "ALL")).toMatchObject({
      startCents: 1_400_000,
      currentCents: 2_800_000,
      changeCents: 1_400_000,
    });
    expect(netWorthView(points, accounts, IMPORTED_TODAY, "1Y")).toMatchObject({
      startCents: 1_537_500,
      currentCents: 2_800_000,
      changeCents: 1_262_500,
    });
  });
});
