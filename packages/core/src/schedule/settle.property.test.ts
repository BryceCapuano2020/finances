import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { holds } from "../testkit/snapshot.ts";
import {
  dueDates,
  overpaidCents,
  proposeEdits,
  scheduleView,
  settle,
  unpaidCents,
} from "./index.ts";
import { entry, row } from "./testkit.ts";
import type { Cadence } from "./types.ts";

const [FROM, TO, TODAY] = ["2026-08-01", "2027-01-31", "2026-12-21"];
const NAMES = ["Elm", "Volt", "Acme"];

const day = fc.integer({ min: 0, max: 180 }).map((n) => addDays("2026-07-20", n));
const cents = fc.constantFrom(500, 4000, 5000, 9000, 10_000, 30_000);
const monthDay = fc.oneof(fc.integer({ min: 1, max: 31 }), fc.constant("last" as const));
const cadence: fc.Arbitrary<Cadence> = fc.oneof(
  fc.record({ every: fc.constant("week" as const), interval: fc.constantFrom(1, 2, 4) }),
  fc.record({
    every: fc.constant("month" as const),
    interval: fc.constantFrom(1, 3),
    day: monthDay,
  }),
  fc.constant({ every: "half-month" as const, days: [1, 15] as [number, number] }),
) as fc.Arbitrary<Cadence>;

const household = fc.record({
  entries: fc
    .array(
      fc.record({
        name: fc.constantFrom(...NAMES),
        amount: cents,
        income: fc.boolean(),
        amountVaries: fc.boolean(),
        cadence,
        anchor: day,
        categoryId: fc.constantFrom(null, "c1"),
      }),
      { maxLength: 4 },
    )
    .map((list) =>
      list.map(({ amount, income, ...e }, i) =>
        entry({ ...e, id: `e${i}`, amountCents: income ? amount : -amount }),
      ),
    ),
  history: fc
    .array(
      fc.record({
        date: day,
        amount: cents,
        income: fc.boolean(),
        name: fc.constantFrom(...NAMES, "Other"),
        categoryId: fc.constantFrom(null, "c1"),
      }),
      { maxLength: 30 },
    )
    .map((list) =>
      list.map((t, i) =>
        row(t.date, t.income ? t.amount : -t.amount, t.name, {
          id: `t${i}`,
          categoryId: t.categoryId,
        }),
      ),
    ),
});

const sum = <T>(list: T[], of: (item: T) => number) => list.reduce((t, x) => t + of(x), 0);

describe("settle over generated households", () => {
  it("uses no payment twice, gives every due date one status and balances", () => {
    holds(household, ({ entries, history }) => {
      const dues = settle(entries, history, FROM, TO, TODAY);
      const used = dues.flatMap((d) => d.payments.map((p) => p.transactionId));
      expect(new Set(used).size).toBe(used.length);
      const keys = dues.map((d) => `${d.entryId}|${d.dueOn}`);
      expect(new Set(keys).size).toBe(keys.length);
      for (const e of entries) {
        const owed = dueDates(e, [e.anchor, FROM].sort().at(-1) as string, TO);
        for (const date of owed) expect(keys).toContain(`${e.id}|${date}`);
      }
      for (const due of dues) {
        expect(["paid", "part-paid", "due", "late"]).toContain(due.status);
        expect(due.paidCents).toBe(Math.abs(sum(due.payments, (p) => p.cents)));
      }
      expect(sum(dues, (d) => d.paidCents) + sum(dues, unpaidCents)).toBe(
        sum(dues, (d) => d.expectedCents) + sum(dues, overpaidCents),
      );
    });
  });
});

describe("scheduleView over generated households", () => {
  // It settles once for both, so it must answer what the two ask for on their own.
  it("has the dues of settle and the edits of proposeEdits for any range", () => {
    const ranges = fc.tuple(day, day, day);
    holds(fc.tuple(household, ranges), ([{ entries, history }, [a, b, today]]) => {
      const [from, to] = [a, b].sort() as [string, string];
      const view = scheduleView(entries, history, { from, to }, today);
      expect(view.dues).toEqual(settle(entries, history, from, to, today));
      expect(view.edits).toEqual(proposeEdits(entries, history, today));
    });
  });
});
