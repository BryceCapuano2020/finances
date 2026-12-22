import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, daysBetween } from "../dates.ts";
import { holds } from "../testkit/snapshot.ts";
import { graceDays } from "./cadence.ts";
import { dueDates, settle } from "./index.ts";
import { entry, row } from "./testkit.ts";
import type { Cadence } from "./types.ts";

const monthDay = fc.oneof(fc.integer({ min: 1, max: 31 }), fc.constant("last" as const));
const cadence = fc.oneof(
  fc.record({ every: fc.constant("week" as const), interval: fc.constantFrom(1, 2, 4) }),
  fc.record({
    every: fc.constant("month" as const),
    interval: fc.constantFrom(1, 2, 3),
    day: monthDay,
  }),
  fc.constant({ every: "half-month" as const, days: [1, 15] as [number, number] }),
) as fc.Arbitrary<Cadence>;

const household = fc.record({
  cadence,
  lateness: fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 1, maxLength: 12 }),
});

describe("settle when every date is paid up to 20 days late", () => {
  it("reads every date paid", () => {
    holds(household, ({ cadence, lateness }) => {
      const bill = entry({ amountCents: -13_000, anchor: "2025-01-01", cadence });
      const dates = dueDates(bill, "2025-01-01", "2028-12-31").slice(0, lateness.length + 1);
      const history = lateness.map((late, i) => {
        const next = dates[i + 1] as string;
        const room = daysBetween(dates[i] as string, next) - graceDays(cadence) - 1;
        return row(addDays(dates[i] as string, Math.min(late, room)), -13_000, "Northwind");
      });
      const last = dates[lateness.length - 1] as string;
      const dues = settle([bill], history, "2025-01-01", last, "2029-02-01");
      expect(dues.map((d) => [d.dueOn, d.status])).toEqual(
        dates.slice(0, lateness.length).map((d) => [d, "paid"]),
      );
    });
  });
});
