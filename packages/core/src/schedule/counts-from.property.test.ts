import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { holds } from "../testkit/snapshot.ts";
import { owedFrom } from "./cadence.ts";
import { dueDates, settle } from "./index.ts";
import { beforeNextPaycheck, entryStatuses } from "./overview.ts";
import { entry, row } from "./testkit.ts";
import type { Cadence, ScheduleEntry } from "./types.ts";

const monthDay = fc.oneof(fc.integer({ min: 1, max: 31 }), fc.constant("last" as const));
const cadence = fc.oneof(
  fc.record({ every: fc.constant("week" as const), interval: fc.constantFrom(1, 2, 4) }),
  fc.record({
    every: fc.constant("month" as const),
    interval: fc.constantFrom(1, 2, 3, 6, 12),
    day: monthDay,
  }),
  fc.constant({ every: "half-month" as const, days: [15, "last"] as [number, "last"] }),
) as fc.Arbitrary<Cadence>;

const TODAY = "2030-02-01";
const day = fc.integer({ min: -900, max: 120 }).map((n) => addDays(TODAY, n));
const household = fc.record({
  cadence,
  anchor: day,
  floor: day,
  paid: fc.array(day, { maxLength: 10 }),
});

const read = (bill: ScheduleEntry, paid: string[]) => {
  const rows = paid.map((date) => row(date, -13_000, "Northwind"));
  return {
    dues: settle([bill], rows, "2027-01-01", "2031-12-31", TODAY),
    status: entryStatuses([bill], rows, TODAY).get(bill.id),
    before: beforeNextPaycheck([bill], rows, TODAY),
  };
};

describe("an entry without a counts-from date", () => {
  it("reads the same as one that counts from its first date or earlier", () => {
    holds(household, ({ cadence, anchor, floor, paid }) => {
      const bill = entry({ amountCents: -13_000, anchor, cadence });
      const earlier = floor < anchor ? floor : anchor;
      const plain = read(bill, paid);
      // A set, because the earlier day is often the first date itself.
      for (const countsFrom of new Set([null, anchor, earlier]))
        expect(read({ ...bill, countsFrom }, paid)).toEqual(plain);
      expect(owedFrom(bill)).toBe(anchor);
    });
  });
});

describe("an entry with a counts-from date", () => {
  it("keeps the rhythm of its first date and owes nothing before that day", () => {
    holds(household, ({ cadence, anchor, floor, paid }) => {
      const bill = entry({ amountCents: -13_000, anchor, cadence, countsFrom: floor });
      const from = owedFrom(bill);
      const rhythm = new Set(dueDates(bill, "2027-01-01", "2031-12-31"));
      const { dues, status } = read(bill, paid);
      for (const due of dues) {
        expect(rhythm.has(due.dueOn)).toBe(true);
        if (due.status !== "paid") expect(due.dueOn >= from).toBe(true);
      }
      if (status?.nextDue && status.status !== "paid") expect(status.nextDue >= from).toBe(true);
    });
  });
});

describe("a short charge from before the counts-from day", () => {
  const bill = entry({
    amountCents: -9_000,
    anchor: "2027-01-30",
    countsFrom: TODAY,
    cadence: { every: "month", interval: 1, day: 30 },
  });
  const rows = (cents: number, date: string) => [row(date, cents, "Northwind")];

  it.each([
    [-200, "2030-01-30"],
    [-6_000, "2030-01-30"],
    [-6_000, "2030-02-03"],
  ])("leaves nothing owed for that date when it is %i on %s", (cents, date) => {
    const dues = settle([bill], rows(cents, date), "2030-01-01", "2030-03-31", "2030-02-04");
    expect(dues.map((d) => [d.dueOn, d.status])).toEqual([
      ["2030-02-28", "due"],
      ["2030-03-30", "due"],
    ]);
  });

  it("still shows the date paid when the charge covers it", () => {
    const dues = settle([bill], rows(-9_000, "2030-01-30"), "2030-01-01", "2030-02-27", TODAY);
    expect(dues.map((d) => [d.dueOn, d.status])).toEqual([["2030-01-30", "paid"]]);
  });
});
