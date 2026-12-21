import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Account, NetWorthBandPoint } from "../domain.ts";
import { headlineFigures } from "../figures/headline.ts";
import { accountsArb, dateArb, holds } from "../testkit/snapshot.ts";
import { wealthTimeline } from "./timeline.ts";
import { type NetWorthRange, netWorthView } from "./view.ts";

const counted = (accounts: Account[]) =>
  accounts.filter((a) => !a.closedOn && !a.hidden).reduce((sum, a) => sum + a.balanceCents, 0);

const pointArb: fc.Arbitrary<NetWorthBandPoint> = fc
  .record({
    date: dateArb,
    cash: fc.integer({ min: 0, max: 1_000_000 }),
    investments: fc.integer({ min: 0, max: 1_000_000 }),
    other: fc.integer({ min: 0, max: 1_000_000 }),
    debt: fc.integer({ min: -1_000_000, max: 0 }),
  })
  .map(({ date, cash, investments, other, debt }) => ({
    date,
    cashCents: cash,
    investmentsCents: investments,
    otherCents: other,
    assetsCents: cash + investments + other,
    liabilitiesCents: debt,
  }));

const pointsArb = fc
  .uniqueArray(pointArb, { selector: (p) => p.date, maxLength: 6 })
  .map((points) => points.toSorted((a, b) => (a.date < b.date ? -1 : 1)));

const rangeArb = fc.constantFrom<NetWorthRange>("1M", "3M", "6M", "YTD", "1Y", "ALL");

const caseArb = fc.record({
  accounts: accountsArb,
  points: pointsArb,
  today: dateArb,
  range: rangeArb,
});

describe("net worth", () => {
  it("equals the sum of open, shown accounts in the chart and the headline", () => {
    holds(caseArb, ({ accounts, points, today, range }) => {
      const view = netWorthView(points, accounts, today, range, { whole: false });
      expect(view.currentCents).toBe(counted(accounts));
      const snapshot = {
        asOf: today,
        accounts,
        categories: [],
        transactions: [],
        budget: [],
        recurring: [],
        rules: [],
        holdings: [],
      };
      expect(headlineFigures(snapshot, today).netWorthCents).toBe(counted(accounts));
    });
  });

  it("ends the wealth timeline at the same figure, with bands that add up", () => {
    holds(caseArb, ({ accounts, points, today, range }) => {
      const { days } = wealthTimeline(points, accounts, today, range);
      expect(days.at(-1)?.netWorthCents).toBe(counted(accounts));
      for (const d of days)
        expect(d.cashCents + d.investmentsCents + d.otherCents + d.debtCents).toBe(d.netWorthCents);
    });
  });
});
