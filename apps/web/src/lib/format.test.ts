import { formatPercent } from "@finances/core";
import { afterEach, describe, expect, it } from "vitest";
import {
  formatCents,
  formatDollars,
  formatNet,
  formatSigned,
  rowShown,
  setShowCents,
  signed,
  totalShown,
} from "./format.ts";

afterEach(() => setShowCents(false));

describe("signed", () => {
  it("uses the core dollar formatter and never a minus", () => {
    expect(signed(1250)).toBe("+$13");
    expect(signed(-1250)).toBe("$13");
    expect(signed(0)).toBe("$0");
  });
  it("takes any formatter", () => {
    expect(signed(0.0123, formatPercent)).toBe("+1.2%");
    expect(signed(-0.02, formatPercent)).toBe("-2.0%");
  });
});

describe("show cents", () => {
  it("shows whole dollars by default", () => {
    expect(formatCents(12_345)).toBe("$123");
    expect(formatDollars(12_350)).toBe("$124");
    expect(formatSigned(-12_345)).toBe("$123");
    expect(formatNet(-12_345)).toBe("+$123");
    expect(signed(12_345)).toBe("+$123");
  });

  it("shows cents everywhere once turned on", () => {
    setShowCents(true);
    expect(formatCents(12_345)).toBe("$123.45");
    expect(formatDollars(12_350)).toBe("$123.50");
    expect(formatSigned(12_345)).toBe("+$123.45");
    expect(formatNet(-12_345)).toBe("+$123.45");
    expect(signed(-12_345)).toBe("$123.45");
  });

  it("rounds each row once and each total from its exact sum once", () => {
    expect([-250, -149, -150, 2_499].map(rowShown)).toEqual([-300, -100, -200, 2_500]);
    expect(totalShown([-250, -149, -150])).toBe(-500);
    setShowCents(true);
    expect(rowShown(-149)).toBe(-149);
    expect(totalShown([-250, -149])).toBe(-399);
  });
});
