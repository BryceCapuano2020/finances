import fc from "fast-check";
import { expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { DatedBalance, InvestmentFlow } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";

const FROM = "2030-01-01";
const DAYS = 60;
const TOLERANCE = 0.025;
const day = (i: number) => addDays(FROM, i);

// One old account. A second opens with money moved from it, new money, or both. All of it sits in
// the same market, so the true return is the market's, whatever the banks report and when.
const world = fc
  .record({
    market: fc.array(fc.integer({ min: -30, max: 30 }), { minLength: DAYS, maxLength: DAYS }),
    old: fc.integer({ min: 1_000_000, max: 90_000_000 }),
    part: fc.oneof(fc.constant(0), fc.constant(100), fc.integer({ min: 1, max: 100 })),
    fresh: fc.oneof(fc.constant(0), fc.integer({ min: 100_000, max: 90_000_000 })),
    opened: fc.integer({ min: 10, max: 40 }),
    shift: fc.integer({ min: -3, max: 3 }),
    reportOut: fc.boolean(),
    reportIn: fc.boolean(),
    late: fc.integer({ min: 0, max: 7 }),
  })
  // Under about a fifth moved along with new money reads as a loss: the stated limit of the rule.
  .filter((w) => (w.part > 0 || w.fresh > 0) && !(w.fresh > 0 && w.part > 1 && w.part < 25));

it("shows the market's return or none, however money moved between accounts", () => {
  let shown = 0;
  fc.assert(
    fc.property(world, (w) => {
      const index = w.market.reduce<number[]>(
        (all, step, i) => [...all, i === 0 ? 1 : (all[i - 1] as number) * (1 + step / 10_000)],
        [],
      );
      const level = (i: number) => index[i] as number;
      const leaves = w.opened + w.shift;
      const moved = Math.round(w.old * level(leaves) * (w.part / 100));
      const arrives = moved + w.fresh;
      const balances: DatedBalance[] = index.flatMap((now, i) => [
        {
          accountId: "a",
          date: day(i),
          balanceCents: Math.round(
            i < leaves ? w.old * now : (w.old * level(leaves) - moved) * (now / level(leaves)),
          ),
        },
        ...(i < w.opened
          ? []
          : [
              {
                accountId: "b",
                date: day(i),
                balanceCents: Math.round((arrives * now) / level(w.opened)),
              },
            ]),
      ]);
      const flows: InvestmentFlow[] = [
        ...(w.reportOut && moved > 0
          ? [{ accountId: "a", date: day(leaves), amountCents: -moved }]
          : []),
        ...(w.reportIn
          ? [{ accountId: "b", date: day(w.opened + w.late), amountCents: arrives }]
          : []),
      ];
      const out = investmentPerformance(
        {
          accounts: ["a", "b"].map((id) => ({
            ...account({
              id,
              balanceCents: balances.findLast((b) => b.accountId === id)?.balanceCents ?? 0,
            }),
            type: "investment" as const,
          })),
          balances,
          flows,
          prices: [{ symbol: "SPY", date: FROM, closeCents: 100 }],
        },
        FROM,
        day(DAYS - 1),
      );
      if (!out.twr) return;
      shown += 1;
      expect(Math.abs(out.twr.total - (level(DAYS - 1) - 1))).toBeLessThan(TOLERANCE);
      expect(Math.abs(out.benchmark?.twr.total ?? Number.NaN)).toBeLessThan(TOLERANCE);
    }),
    { numRuns: 600, seed: 7 },
  );
  expect(shown).toBeGreaterThan(200);
});
