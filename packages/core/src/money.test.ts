import { describe, expect, it } from "vitest";
import {
  changeOf,
  formatAxis,
  formatBalance,
  formatBalanceAxis,
  formatCents,
  formatDollars,
  formatNet,
  formatPercent,
  formatSigned,
  MAX_MONEY_CENTS,
  niceTicks,
  parseMoneyInput,
  plannedLabel,
  searchAmountRange,
} from "./money.ts";

const CENTS = { cents: true };

describe("formatCents", () => {
  it("shows whole dollars by default", () => {
    expect(formatCents(123456)).toBe("$1,235");
    expect(formatCents(123449)).toBe("$1,234");
  });

  it("formats positive amounts with grouping when cents are on", () => {
    expect(formatCents(123456, CENTS)).toBe("$1,234.56");
  });

  it("never prints a minus", () => {
    expect(formatCents(-5, CENTS)).toBe("$0.05");
    expect(formatCents(-5)).toBe("$0");
  });

  it("formats zero", () => {
    expect(formatCents(0, CENTS)).toBe("$0.00");
  });

  it("rejects fractional cents", () => {
    expect(() => formatCents(1.5)).toThrow(RangeError);
  });
});

describe("formatDollars", () => {
  it("rounds to whole dollars and never prints a minus", () => {
    expect(formatDollars(123456)).toBe("$1,235");
    expect(formatDollars(-150000)).toBe("$1,500");
    expect(formatDollars(-40)).toBe("$0");
  });

  it("shows cents when asked", () => {
    expect(formatDollars(123456, CENTS)).toBe("$1,234.56");
  });
});

describe("formatPercent", () => {
  it("formats a ratio", () => {
    expect(formatPercent(0.341)).toBe("34.1%");
    expect(formatPercent(-0.012, 2)).toBe("-1.20%");
  });
});

describe("edge cases", () => {
  it("never prints negative zero", () => {
    expect(formatCents(-0, CENTS)).toBe("$0.00");
    expect(formatDollars(-0)).toBe("$0");
  });

  it("rejects values that are not finite", () => {
    expect(() => formatDollars(Number.NaN)).toThrow(RangeError);
  });
});

describe("niceTicks", () => {
  it("starts at 0 and uses round steps", () => {
    expect(niceTicks(1000, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(940, 4)).toEqual([0, 250, 500, 750, 1000]);
    expect(niceTicks(87, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(1800, 4)).toEqual([0, 500, 1000, 1500, 2000]);
    expect(niceTicks(7, 5)).toEqual([0, 2, 4, 6, 8]);
  });

  it("returns only zero and one step for an empty range", () => {
    expect(niceTicks(0, 4)).toEqual([0, 1]);
  });
});

describe("formatAxis", () => {
  it("shortens thousands and millions", () => {
    expect(formatAxis(0)).toBe("$0");
    expect(formatAxis(50000)).toBe("$500");
    expect(formatAxis(100000)).toBe("$1K");
    expect(formatAxis(250000)).toBe("$2.5K");
    expect(formatAxis(15000000)).toBe("$150K");
    expect(formatAxis(120000000)).toBe("$1.2M");
    expect(formatAxis(-250000)).toBe("$2.5K");
  });

  it("keeps a quarter of a million and never prints a thousand thousands", () => {
    expect(formatAxis(125_000_000)).toBe("$1.25M");
    expect(formatAxis(99_996_000)).toBe("$1M");
  });
});

describe("formatBalance", () => {
  it("keeps the minus on an overdrawn balance", () => {
    expect(formatBalance(-148_000)).toBe("-$1,480");
    expect(formatBalance(-148_050, { cents: true })).toBe("-$1,480.50");
  });
  it("shows no sign on a positive balance or a shown zero", () => {
    expect(formatBalance(148_000)).toBe("$1,480");
    expect(formatBalance(-20)).toBe("$0");
  });
});

describe("formatSigned", () => {
  it("uses a plus and never a minus", () => {
    expect(formatSigned(45700)).toBe("+$457");
    expect(formatSigned(-45700)).toBe("$457");
    expect(formatSigned(0)).toBe("$0");
  });

  it("keeps the plus with cents", () => {
    expect(formatSigned(45750, CENTS)).toBe("+$457.50");
    expect(formatSigned(-45750, CENTS)).toBe("$457.50");
    expect(formatSigned(20, CENTS)).toBe("+$0.20");
    expect(formatSigned(0, CENTS)).toBe("$0.00");
  });
});

describe("searchAmountRange", () => {
  const finds = (text: string, cents: number) => {
    const range = searchAmountRange(text);
    return range !== null && cents >= range.min && cents <= range.max;
  };

  it("finds a row by whole dollars, with or without the symbol, and by exact cents", () => {
    for (const text of ["66", "$66", "66.24", "-$66.24"]) expect(finds(text, 6624)).toBe(true);
    expect(finds("67", 6670)).toBe(true);
    expect(finds("66", 6670)).toBe(true);
    expect(finds("66.25", 6624)).toBe(false);
    expect(finds("65", 6624)).toBe(false);
  });

  it("reads grouping and a single decimal", () => {
    expect(searchAmountRange("$1,200")).toEqual({ min: 119_950, max: 120_099 });
    expect(searchAmountRange("12.5")).toEqual({ min: 1250, max: 1250 });
  });

  it("rejects words and long fractions", () => {
    expect(searchAmountRange("coffee")).toBeNull();
    expect(searchAmountRange("12.505")).toBeNull();
    expect(searchAmountRange("")).toBeNull();
  });
});

describe("formatNet", () => {
  it("shows net money in with a plus and net spending plain", () => {
    expect(formatNet(-72500)).toBe("+$725");
    expect(formatNet(72500)).toBe("$725");
    expect(formatNet(-20)).toBe("$0");
    expect(formatNet(-20, CENTS)).toBe("+$0.20");
    expect(formatNet(72550, CENTS)).toBe("$725.50");
  });
});

describe("MAX_MONEY_CENTS", () => {
  it("is ten million dollars, the largest amount a field takes", () => {
    expect(MAX_MONEY_CENTS).toBe(1_000_000_000);
    expect(formatCents(MAX_MONEY_CENTS)).toBe("$10,000,000");
  });
});

describe("parseMoneyInput", () => {
  const cents = (t: string) => parseMoneyInput(t);
  it("reads plain, grouped and decorated amounts", () => {
    expect(cents("12.34")).toEqual({ ok: true, cents: 1234 });
    expect(cents(" $1,000 ")).toEqual({ ok: true, cents: 100000 });
    expect(cents("12,345.67")).toEqual({ ok: true, cents: 1234567 });
    expect(cents("0.1")).toEqual({ ok: true, cents: 10 });
    expect(cents("12.")).toEqual({ ok: true, cents: 1200 });
    expect(cents(".5")).toEqual({ ok: true, cents: 50 });
    expect(cents("0")).toEqual({ ok: true, cents: 0 });
    expect(cents("1.15")).toEqual({ ok: true, cents: 115 });
  });
  it("rejects misplaced commas, extra decimals and junk", () => {
    for (const t of [
      "1,5",
      "1,00",
      ",5",
      "1,0000",
      "$1,000.005",
      "abc",
      "",
      "-3",
      "$",
      ".",
      "1.2.3",
    ])
      expect(cents(t)).toEqual({ ok: false, error: "Invalid" });
  });
  it("refuses amounts above the cap", () => {
    expect(cents("10,000,000")).toEqual({ ok: true, cents: MAX_MONEY_CENTS });
    expect(cents("10000000.01")).toEqual({ ok: false, error: "Too large" });
    expect(cents("99999999999")).toEqual({ ok: false, error: "Too large" });
    expect(cents("99999999999999999999")).toEqual({ ok: false, error: "Too large" });
  });
});

describe("formatBalanceAxis", () => {
  it("keeps the minus on a balance below zero", () => {
    expect([-20000000, -250000, 0, 250000].map(formatBalanceAxis)).toEqual([
      "-$200K",
      "-$2.5K",
      "$0",
      "$2.5K",
    ]);
    expect(formatBalanceAxis(-20)).toBe("$0");
  });
});

describe("plannedLabel", () => {
  it("shows cents only when there are any", () => {
    expect(plannedLabel(1200)).toBe("$12");
    expect(plannedLabel(1250)).toBe("$12.50");
  });
});

it("splits a change into its arrow and its size", () => {
  expect(changeOf(500)).toEqual({ arrow: "up", size: 500 });
  expect(changeOf(-0.031)).toEqual({ arrow: "down", size: 0.031 });
  expect(changeOf(0)).toEqual({ arrow: null, size: 0 });
  expect(changeOf(40, { whole: true })).toEqual({ arrow: null, size: 0 });
  expect(changeOf(-50, { whole: true })).toEqual({ arrow: "down", size: 50 });
  expect(changeOf(40, { whole: false })).toEqual({ arrow: "up", size: 40 });
});
