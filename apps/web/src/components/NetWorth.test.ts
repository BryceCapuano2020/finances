import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { formatBalance, setShowCents } from "../lib/format.ts";
import { shownChange, signedChange } from "./NetWorth.tsx";

const read = (text: string) => Number(text.replace(/[$,+]/g, ""));
const cents = fc.integer({ min: -100_000_000, max: 100_000_000 });

describe("the net worth figures on a confirm", () => {
  afterEach(() => setShowCents(false));

  it.each([false, true])("add up as shown, with cents %s", (on) => {
    setShowCents(on);
    fc.assert(
      fc.property(cents, cents, (now, after) => {
        const change = shownChange(now, after);
        const said = change ? read(signedChange(change)) : 0;
        expect(said).toBeCloseTo(read(formatBalance(after)) - read(formatBalance(now)), 2);
      }),
      { numRuns: 2000 },
    );
  });

  it("has no change when the two read the same", () => {
    expect(shownChange(12_000_00, 12_000_00 - 49)).toBe(0);
    setShowCents(true);
    expect(shownChange(12_000_00, 12_000_00 - 49)).toBe(-49);
  });
});
