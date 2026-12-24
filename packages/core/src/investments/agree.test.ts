import fc from "fast-check";
import { expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { DatedBalance, InvestmentFlow } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";
import { portfolioReturns } from "./portfolio-returns.ts";

const day = (i: number) => addDays("2030-01-01", i);
const IDS = ["a", "b", "c"];
const DAYS = 60;

const event = fc.record({
  day: fc.integer({ min: 1, max: DAYS - 1 }),
  account: fc.integer({ min: 0, max: 2 }),
  other: fc.integer({ min: 0, max: 2 }),
  cents: fc.integer({ min: 1, max: 40 }).map((n) => n * 5_000),
  kind: fc.constantFrom("paid", "taken", "moved", "market"),
  told: fc.constantFrom("both", "out", "in", "neither"),
  lag: fc.constantFrom(0, 0, 0, 1, 2, -1),
});

const history = fc.record({
  accounts: fc.integer({ min: 1, max: 3 }),
  opens: fc.array(fc.constantFrom(0, 0, 10, 30), { minLength: 3, maxLength: 3 }),
  starts: fc.array(fc.constantFrom(0, 100_000, 500_000), { minLength: 3, maxLength: 3 }),
  events: fc.array(event, { maxLength: 8 }),
  from: fc.constantFrom(0, 0, 5, 20),
});

it("totals what was paid in the same way for the tile and the rows", () => {
  let told = 0;
  fc.assert(
    fc.property(history, (h) => {
      const ids = IDS.slice(0, h.accounts);
      const cents: number[] = ids.map((_, k) => (h.opens[k] === 0 ? (h.starts[k] ?? 0) : 0));
      const balances: DatedBalance[] = [];
      const flows: InvestmentFlow[] = [];
      for (let i = 0; i < DAYS; i += 1) {
        ids.forEach((_, k) => {
          if (i > 0 && h.opens[k] === i) cents[k] = h.starts[k] ?? 0;
        });
        for (const e of h.events.filter((x) => x.day === i)) {
          const k = e.account % ids.length;
          const to = e.other % ids.length;
          const report = (at: number, amountCents: number) =>
            flows.push({ accountId: ids[at] as string, date: day(i + e.lag), amountCents });
          if (i < (h.opens[k] ?? 0)) continue;
          if (e.kind === "market") cents[k] = Math.round((cents[k] ?? 0) * 1.01);
          else if (e.kind === "paid") {
            cents[k] = (cents[k] ?? 0) + e.cents;
            report(k, e.cents);
          } else {
            const amount = Math.min(e.cents, cents[k] ?? 0);
            if (amount === 0) continue;
            if (e.kind === "taken") {
              cents[k] = (cents[k] ?? 0) - amount;
              report(k, -amount);
            } else if (to !== k) {
              cents[k] = (cents[k] ?? 0) - amount;
              cents[to] = (cents[to] ?? 0) + amount;
              if (e.told === "both" || e.told === "out") report(k, -amount);
              if (e.told === "both" || e.told === "in") report(to, amount);
            }
          }
        }
        ids.forEach((accountId, k) => {
          if (i >= (h.opens[k] ?? 0) || (cents[k] ?? 0) > 0)
            balances.push({ accountId, date: day(i), balanceCents: cents[k] ?? 0 });
        });
      }
      const input = {
        accounts: ids.map((id, k) => ({
          ...account({ id, balanceCents: cents[k] ?? 0 }),
          type: "investment" as const,
          depositsKnownSince: "2000-01-01",
          depositsCheckedOn: day(DAYS - 1),
          updatedAt: day(DAYS - 1),
        })),
        balances,
        flows,
        prices: [],
      };
      const tile = investmentPerformance(input, day(h.from), day(DAYS - 1));
      const { portfolio } = portfolioReturns(input, day(h.from), day(DAYS - 1));
      expect(tile.contributions?.netCents ?? null).toBe(portfolio.netContributionsCents);
      const { startValueCents, netContributionsCents, marketChangeCents, valueCents } = portfolio;
      if (netContributionsCents === null) return;
      if (startValueCents === null || marketChangeCents === null) return;
      told += 1;
      expect(startValueCents + netContributionsCents + marketChangeCents).toBe(valueCents);
    }),
    { numRuns: 500, seed: 7 },
  );
  expect(told).toBeGreaterThan(200);
});
