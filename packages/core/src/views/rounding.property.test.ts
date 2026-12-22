import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { breakdownView } from "../budget/hero.ts";
import { roundedToDollars } from "../budget/round.ts";
import { monthEnd } from "../dates.ts";
import { formatNet, formatSigned } from "../money.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import {
  apportionShown,
  differenceCents,
  shownCents,
  sumCents,
  totalShownCents,
} from "./rounding.ts";

const centsArb = fc.integer({ min: -100_000_000, max: 100_000_000 });

const allowed = (parts: number) => 100 * Math.floor((parts + 1) / 2);

describe("shownCents", () => {
  it("rounds to whole dollars within half a dollar, half away from zero", () => {
    holds(
      centsArb,
      (cents) => {
        const shown = shownCents(cents);
        expect(Math.abs(shown % 100)).toBe(0);
        expect(Math.abs(shown - cents)).toBeLessThanOrEqual(50);
        expect(shownCents(-cents)).toBe(-shown || 0);
        if (Math.abs(cents) % 100 === 50) expect(Math.abs(shown)).toBeGreaterThan(Math.abs(cents));
        expect(shownCents(cents, false)).toBe(cents);
      },
      1000,
    );
  });

  it("never flips a sign and keeps order", () => {
    holds(
      fc.tuple(centsArb, centsArb),
      ([a, b]) => {
        expect(shownCents(a) * a).toBeGreaterThanOrEqual(0);
        if (a <= b) expect(shownCents(a)).toBeLessThanOrEqual(shownCents(b));
      },
      1000,
    );
  });

  it("keeps shown parts within the documented distance of the shown total", () => {
    holds(
      fc.array(centsArb, { minLength: 1, maxLength: 12 }),
      (parts) => {
        const shownParts = sumCents(parts.map((c) => shownCents(c)));
        const gap = Math.abs(shownParts - totalShownCents(parts));
        expect(gap).toBeLessThanOrEqual(allowed(parts.length));
        expect(totalShownCents(parts, false)).toBe(sumCents(parts));
      },
      1000,
    );
  });

  it("makes a difference equal the difference of the two shown figures", () => {
    holds(
      fc.tuple(centsArb, centsArb),
      ([a, b]) => {
        expect(differenceCents(a, b)).toBe(shownCents(a) - shownCents(b));
        expect(Math.abs(differenceCents(a, b) - (a - b))).toBeLessThanOrEqual(100);
      },
      1000,
    );
  });
});

describe("roundedToDollars", () => {
  it("adds up to the rounded total and moves each part less than a dollar", () => {
    holds(
      fc.array(fc.integer({ min: 0, max: 1_000_000 }), { maxLength: 31 }),
      (parts) => {
        const dollars = roundedToDollars(parts);
        expect(sumCents(dollars)).toBe(shownCents(sumCents(parts)));
        dollars.forEach((d, i) => {
          expect(Math.abs(d % 100)).toBe(0);
          expect(Math.abs(d - (parts[i] ?? 0))).toBeLessThan(100);
        });
      },
      1000,
    );
  });
});

describe("apportionShown", () => {
  it("adds up to the rounded total and moves each part less than a dollar, of either sign", () => {
    holds(
      fc.array(centsArb, { maxLength: 31 }),
      (parts) => {
        const dollars = apportionShown(parts);
        expect(sumCents(dollars)).toBe(shownCents(sumCents(parts)));
        dollars.forEach((d, i) => {
          expect(Math.abs(d % 100)).toBe(0);
          expect(Math.abs(d - (parts[i] ?? 0))).toBeLessThan(100);
        });
      },
      1000,
    );
  });
});

describe("the Breakdown card", () => {
  it("rounds the total once and apportions the slices to it by largest remainder", () => {
    holds(snapshotArb, ({ snapshot, month }) => {
      const from = `${month}-01`;
      const exact = breakdownView(snapshot, from, monthEnd(month), { whole: false });
      const shown = breakdownView(snapshot, from, monthEnd(month));
      expect(shown.totalCents).toBe(shownCents(exact.totalCents));
      expect(shown.slices.map((s) => s.cents)).toEqual(
        apportionShown(exact.slices.map((s) => s.cents)),
      );
      expect(sumCents(shown.slices.map((s) => s.cents))).toBe(shown.totalCents);
    });
  });
});

describe("the sign rule", () => {
  it("shows spending with no minus and money in with a plus", () => {
    holds(
      fc.tuple(centsArb, fc.boolean()),
      ([cents, showCents]) => {
        const text = formatNet(cents, { cents: showCents });
        const shown = showCents ? cents : shownCents(cents);
        expect(text).not.toContain("-");
        expect(text.startsWith("+")).toBe(shown < 0);
        expect(formatSigned(cents, { cents: showCents }).startsWith("+")).toBe(shown > 0);
      },
      1000,
    );
  });

  it("keeps spending positive and money in negative in Breakdown slices", () => {
    holds(snapshotArb, ({ snapshot, month }) => {
      const view = breakdownView(snapshot, `${month}-01`, monthEnd(month), { whole: false });
      for (const slice of view.slices) {
        const rows = slice.rows ?? [];
        const net = 0 - rows.reduce((t, r) => t + r.amountCents, 0);
        if (slice.rows) expect(slice.cents).toBe(net);
        expect(formatNet(slice.cents)).not.toContain("-");
      }
    });
  });
});
