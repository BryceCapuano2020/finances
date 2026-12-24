import fc from "fast-check";
import { expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { DatedBalance, InvestmentFlow } from "../domain.ts";
import { account } from "../insights/testkit.ts";
import { investmentPerformance } from "./performance.ts";

const FROM = "2030-01-01";
const DAYS = 365;
const TENTH = 0.001;
const IDS = ["a", "b", "c", "d"];
const day = (i: number) => addDays(FROM, i);

// Four accounts in one market, each paid into monthly, every deposit reported on its day.
const year = fc.record({
  market: fc.array(fc.integer({ min: -250, max: 250 }), { minLength: DAYS, maxLength: DAYS }),
  held: fc.array(fc.integer({ min: 500_000, max: 20_000_000 }), { minLength: 4, maxLength: 4 }),
  paid: fc.array(
    fc.record({
      cents: fc.integer({ min: 5_000, max: 500_000 }),
      on: fc.integer({ min: 1, max: 28 }),
    }),
    { minLength: 4, maxLength: 4 },
  ),
});

it("shows every return of a plain year of monthly deposits, to a tenth of a point", () => {
  fc.assert(
    fc.property(year, (y) => {
      const index = y.market.reduce<number[]>(
        (all, step, i) => [...all, i === 0 ? 1 : (all[i - 1] as number) * (1 + step / 10_000)],
        [],
      );
      const level = (i: number) => index[i] as number;
      const flows: InvestmentFlow[] = IDS.flatMap((accountId, k) =>
        Array.from({ length: 12 }, (_, month) => ({
          accountId,
          date: day(month * 30 + (y.paid[k]?.on ?? 1)),
          amountCents: y.paid[k]?.cents ?? 0,
        })),
      );
      const balances: DatedBalance[] = IDS.flatMap((accountId, k) => {
        const mine = new Map(
          flows.filter((f) => f.accountId === accountId).map((f) => [f.date, f.amountCents]),
        );
        let cents = y.held[k] ?? 0;
        return index.map((now, i) => {
          if (i > 0) cents = (cents * now) / level(i - 1) + (mine.get(day(i)) ?? 0);
          return { accountId, date: day(i), balanceCents: Math.round(cents) };
        });
      });
      const out = investmentPerformance(
        {
          accounts: IDS.map((id) => ({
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
          prices: [],
        },
        FROM,
        day(DAYS - 1),
      );
      const truth = level(DAYS - 1) - 1;
      for (const total of [out.twr, ...out.accounts.map((a) => a.twr)]) {
        expect(total).not.toBeNull();
        expect(Math.abs((total?.total ?? 0) - truth)).toBeLessThan(TENTH);
      }
    }),
    { numRuns: 10, seed: 5 },
  );
}, 120_000);
