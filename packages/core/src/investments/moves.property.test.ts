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
    // What the receiving account held before, or nothing when the move opens it.
    held: fc.oneof(fc.constant(0), fc.integer({ min: 100_000, max: 90_000_000 })),
  })
  // Under about a fifth moved along with new money reads as a loss: the stated limit of the rule.
  .filter((w) => (w.part > 0 || w.fresh > 0) && !(w.fresh > 0 && w.part > 1 && w.part < 25))
  // New money no bank reports into an account that already held some cannot be told from a gain.
  .filter((w) => w.held === 0 || w.fresh === 0)
  // With one bank silent and money already held, a move under a quarter of either account can hide
  // in that account's market day. A move under a fiftieth of everything is inside the tolerance.
  .filter((w) => {
    const moved = (w.old * w.part) / 100;
    const both = w.reportOut && w.reportIn;
    const plain = moved >= w.held / 4 && w.part >= 25;
    return both || w.held === 0 || plain || moved <= (w.old + w.held) / 50;
  });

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
        ...(i < w.opened && w.held === 0
          ? []
          : [
              {
                accountId: "b",
                date: day(i),
                balanceCents: Math.round(
                  w.held * now + (i < w.opened ? 0 : (arrives * now) / level(w.opened)),
                ),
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
            depositsKnownSince: "2000-01-01",
            depositsCheckedOn: day(DAYS - 1),
            updatedAt: day(DAYS - 1),
          })),
          balances,
          flows,
          prices: [{ symbol: "SPY", date: FROM, closeCents: 100 }],
        },
        FROM,
        day(DAYS - 1),
      );
      // The market moves what left and what arrived by a little, and a linked balance is not paid in.
      const paidIn = out.contributions?.netCents;
      if (paidIn !== undefined)
        expect(Math.min(Math.abs(paidIn), Math.abs(paidIn - w.fresh))).toBeLessThanOrEqual(
          TOLERANCE * (w.old + w.held),
        );
      if (!out.twr) return;
      // A deposit into money already held, dated after the balance shows it, shifts the figure.
      if (w.held > 0 && w.reportIn && w.late > 0) return;
      shown += 1;
      expect(Math.abs(out.twr.total - (level(DAYS - 1) - 1))).toBeLessThan(TOLERANCE);
      expect(Math.abs(out.benchmark?.twr.total ?? Number.NaN)).toBeLessThan(TOLERANCE);
    }),
    { numRuns: 1500, seed: 7 },
  );
  expect(shown).toBeGreaterThan(200);
});

const paid = fc.record({
  market: fc.array(fc.integer({ min: -400, max: 400 }), { minLength: DAYS, maxLength: DAYS }),
  a: fc.integer({ min: 1_000_000, max: 90_000_000 }),
  b: fc.integer({ min: 1_000_000, max: 90_000_000 }),
  deposits: fc.uniqueArray(
    fc.record({
      at: fc.integer({ min: 1, max: DAYS - 4 }),
      cents: fc.integer({ min: 1_000, max: 3_000_000 }),
      late: fc.integer({ min: 0, max: 3 }),
    }),
    { minLength: 1, maxLength: 3, selector: (d) => d.at },
  ),
});

it("keeps the return of deposits from outside, however the market moves", () => {
  fc.assert(
    fc.property(paid, (w) => {
      const index = w.market.reduce<number[]>(
        (all, step, i) => [...all, i === 0 ? 1 : (all[i - 1] as number) * (1 + step / 10_000)],
        [],
      );
      const level = (i: number) => index[i] as number;
      const balances: DatedBalance[] = index.flatMap((now, i) => [
        {
          accountId: "a",
          date: day(i),
          balanceCents: Math.round(
            w.deposits
              .filter((d) => d.at <= i)
              .reduce((sum, d) => sum + (d.cents * now) / level(d.at), w.a * now),
          ),
        },
        { accountId: "b", date: day(i), balanceCents: Math.round(w.b * now) },
      ]);
      const out = investmentPerformance(
        {
          accounts: ["a", "b"].map((id) => ({
            ...account({
              id,
              balanceCents: balances.findLast((b) => b.accountId === id)?.balanceCents ?? 0,
            }),
            type: "investment" as const,
            depositsKnownSince: "2000-01-01",
            depositsCheckedOn: day(DAYS - 1),
            updatedAt: day(DAYS - 1),
          })),
          balances,
          flows: w.deposits.map((d) => ({
            accountId: "a",
            date: day(d.at + d.late),
            amountCents: d.cents,
          })),
          prices: [],
        },
        FROM,
        day(DAYS - 1),
      );
      expect(out.twr).not.toBeNull();
      // A deposit dated after the balance shows it shifts the figure, so only on-time ones are exact.
      if (w.deposits.every((d) => d.late === 0))
        expect(Math.abs((out.twr?.total ?? 0) - (level(DAYS - 1) - 1))).toBeLessThan(TOLERANCE * 2);
    }),
    { numRuns: 1500, seed: 11 },
  );
});
