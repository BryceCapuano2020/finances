import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { shortNumber } from "./short-number.ts";

const SIZE = { K: 1e3, M: 1e6, B: 1e9 };

const read = (text: string): number => {
  const unit = text.at(-1) as keyof typeof SIZE;
  return unit in SIZE ? Number(text.slice(0, -1)) * SIZE[unit] : Number(text);
};

describe("shortNumber", () => {
  it.each([
    [0, "0"],
    [0.4, "0"],
    [949.49, "949"],
    [999.49, "999"],
    [999.5, "1K"],
    [1_049, "1K"],
    [1_050, "1.1K"],
    [30_200, "30.2K"],
    [50_000, "50K"],
    [167_785, "167.8K"],
    [999_949, "999.9K"],
    [999_950, "1M"],
    [1_250_000, "1.25M"],
    [1_234_567, "1.23M"],
    [999_995_000, "1B"],
    [2_500_000_000, "2.5B"],
    [-30_200, "-30.2K"],
    [-0.4, "0"],
  ])("shortens %d to %s", (value, text) => {
    expect(shortNumber(value)).toBe(text);
  });

  it("stays within half of its last digit and never turns the order around", () => {
    const amount = fc.integer({ min: -5_000_000_000, max: 5_000_000_000 });
    fc.assert(
      fc.property(amount, amount, (a, b) => {
        const [low, high] = a < b ? [a, b] : [b, a];
        expect(read(shortNumber(low))).toBeLessThanOrEqual(read(shortNumber(high)));
        const step = Math.abs(a) < 999.5 ? 1 : Math.abs(a) < 999_950 ? 100 : 10_000;
        const allowed = Math.abs(a) < 999_995_000 ? step / 2 : 5_000_000;
        expect(Math.abs(read(shortNumber(a)) - a)).toBeLessThanOrEqual(allowed + 1e-3);
      }),
    );
  });

  it("rejects a value that is not finite", () => {
    expect(() => shortNumber(Number.NaN)).toThrow();
  });
});
