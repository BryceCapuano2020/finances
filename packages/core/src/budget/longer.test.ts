import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { historyStart } from "../agent/usual.ts";
import { addMonths, monthOf } from "../dates.ts";
import type { IsoDate, Snapshot } from "../domain.ts";
import { tx } from "../insights/testkit.ts";
import { type CompareTo, comparePeriod, periodCompareAvailability } from "../period/compare.ts";
import { heldAxis } from "../period/pace-axis.ts";
import { periodOf } from "../period/period.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { categoryMonthly, categoryPace, categoryTopMerchants } from "./category-view.ts";
import { includedFlexible } from "./flexible.ts";
import { longerStart, merchantsLackRows, referenceReserveCents, usualLacksRows } from "./longer.ts";
import { windowed } from "./older.ts";

const everyMonth = (snapshot: Snapshot, today: IsoDate): Snapshot => {
  const first = snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? monthOf(today);
  const filler = [];
  for (let month = first; month < monthOf(today); month = addMonths(month, 1))
    filler.push(tx({ id: `hidden-${month}`, date: `${month}-01`, countAsSpending: false }));
  return { ...snapshot, transactions: [...snapshot.transactions, ...filler] };
};

const household = fc.record({ drawn: snapshotArb, back: fc.integer({ min: 0, max: 12 }) });

describe("a past month near the start of the loaded rows", { timeout: 120_000 }, () => {
  it("has the full usual line once the longer read is used", () => {
    holds(household, ({ drawn: { snapshot, today }, back }) => {
      const full = everyMonth(snapshot, today);
      const loaded = windowed(full, historyStart(today));
      const period = periodOf("month", `${addMonths(monthOf(today), -back)}-01`);
      const long = usualLacksRows(loaded, period);
      const shown = long ? windowed(full, longerStart(today)) : loaded;
      const since = long ? longerStart(today) : historyStart(today);
      expect(comparePeriod(shown, period, today, "usual", since)).toEqual(
        comparePeriod(full, period, today, "usual", longerStart(today)),
      );
    });
  });

  it("knows from the app's rows how high the line to come will end", () => {
    const to = fc.constantFrom<CompareTo>("usual", "previous", "lastYear");
    holds(fc.record({ household, to }), ({ household: { drawn, back }, to }) => {
      const { snapshot, today } = drawn;
      const full = includedFlexible(everyMonth(snapshot, today));
      const loaded = windowed(everyMonth(snapshot, today), historyStart(today));
      const period = periodOf("month", `${addMonths(monthOf(today), -back)}-01`);
      const since = longerStart(today);
      const shown = periodCompareAvailability(full, period, today, since)[to] ? to : "usual";
      expect(referenceReserveCents(includedFlexible(loaded), period, to)).toBe(
        comparePeriod(full, period, today, shown, since).referenceTotalCents,
      );
    });
  });

  it("has the full top merchants once the longer read is used", () => {
    holds(household, ({ drawn: { snapshot, today }, back }) => {
      const full = everyMonth(snapshot, today);
      const loaded = windowed(full, historyStart(today));
      const month = addMonths(monthOf(today), -back);
      const shown = merchantsLackRows(loaded, month) ? windowed(full, longerStart(today)) : loaded;
      for (const { id } of full.categories)
        expect(categoryTopMerchants(shown, id, month)).toEqual(
          categoryTopMerchants(full, id, month),
        );
    });
  });

  it("shows the thirteenth month of a category as the full history does", () => {
    holds(snapshotArb, ({ snapshot, today }) => {
      const full = everyMonth(snapshot, today);
      const loaded = windowed(full, historyStart(today));
      const current = monthOf(today);
      const month = addMonths(current, -12);
      for (const { id } of full.categories) {
        const bars = categoryMonthly(loaded, id, current, month);
        expect(bars.map((b) => b.month)).toContain(month);
        expect(bars).toEqual(categoryMonthly(full, id, current, month));
        expect(categoryPace(loaded, id, month, today)).toEqual(
          categoryPace(full, id, month, today),
        );
      }
    });
  });

  it("adds a thirteenth bar for that month alone", () => {
    holds(fc.record({ drawn: snapshotArb, back: fc.integer({ min: 0, max: 14 }) }), (at) => {
      const { snapshot, today } = at.drawn;
      const current = monthOf(today);
      const asked = addMonths(current, -at.back);
      const bars = categoryMonthly(snapshot, "any", current, asked);
      expect(bars).toHaveLength(at.back === 12 ? 13 : 12);
      expect(bars.at(-1)?.month).toBe(current);
    });
  });

  it("asks for nothing when the month being read is the current one", () => {
    holds(snapshotArb, ({ snapshot, today }) => {
      const loaded = windowed(snapshot, historyStart(today));
      expect(usualLacksRows(loaded, periodOf("month", today))).toBe(false);
      expect(merchantsLackRows(loaded, monthOf(today))).toBe(false);
    });
  });
});

describe("the scale reserved for a line still loading", () => {
  const spent = [0, 2_000_00];

  it("is the same before and after the line arrives", () => {
    const before = heldAxis(spent, [], 9_000_00, null);
    expect(before.topCents).toBeGreaterThanOrEqual(9_000_00);
    expect(heldAxis(spent, [0, 9_000_00], 9_000_00, null)).toEqual(before);
  });

  it("stays when the line runs a little past its end and still fits", () => {
    const before = heldAxis(spent, [], 8_900_00, null);
    expect(heldAxis(spent, [0, before.topCents, 8_900_00], 8_900_00, null)).toEqual(before);
  });

  it("grows rather than cut off a line that does not fit", () => {
    const before = heldAxis(spent, [], 1_000_00, null);
    const after = heldAxis(spent, [0, before.topCents * 2], 1_000_00, null);
    expect(after.topCents).toBeGreaterThanOrEqual(before.topCents * 2);
  });
});
