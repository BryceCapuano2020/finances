import { describe, expect, it } from "vitest";
import { type Replacement, replacementFigures } from "./replacement.ts";

const wholes = [{ id: "old", cents: 6_000_000 }];
const accounts = [
  { id: "a", cents: 2_000_000 },
  { id: "b", cents: 1_000_000 },
  { id: "c", cents: null },
];
const figures = (parts: string[], all: string[] = [], of: Replacement["accounts"] = accounts) =>
  replacementFigures({
    netWorthCents: 6_000_000,
    wholes,
    accounts: of,
    parts: Object.fromEntries(parts.map((id) => [id, "old"])),
    chosenAll: new Set(all),
  });

describe("what replacing an imported account does", () => {
  it("counts every new account as new money until it is ticked", () => {
    expect(figures([]).netWorth).toEqual({ now: 6_000_000, after: 9_000_000 });
    expect(figures([]).wholes.old).toEqual({
      totalCents: 6_000_000,
      leftCents: 6_000_000,
      removed: false,
      ask: false,
    });
  });

  it("takes each ticked account out of the old one", () => {
    const view = figures(["a", "b"]);
    expect(view.wholes.old).toEqual({
      totalCents: 6_000_000,
      leftCents: 3_000_000,
      removed: false,
      ask: true,
    });
    expect(view.netWorth).toEqual({ now: 6_000_000, after: 6_000_000 });
  });

  it("drops what is left when that was all", () => {
    const view = figures(["a", "b"], ["old"]);
    expect(view.wholes.old).toEqual({
      totalCents: 6_000_000,
      leftCents: 3_000_000,
      removed: true,
      ask: true,
    });
    expect(view.netWorth.after).toBe(3_000_000);
  });

  it("closes it with nothing left, without asking, and counts the extra", () => {
    const view = figures(["a"], [], [{ id: "a", cents: 7_000_000 }]);
    expect(view.wholes.old).toEqual({
      totalCents: 6_000_000,
      leftCents: 0,
      removed: true,
      ask: false,
    });
    expect(view.netWorth.after).toBe(7_000_000);
  });

  it("counts an account matched to an imported one in its place", () => {
    const view = figures([], [], [{ id: "a", cents: 2_100_000, insteadOfCents: 2_000_000 }]);
    expect(view.netWorth.after).toBe(6_100_000);
  });

  it("adds what is left to the accounts already counted", () => {
    const view = replacementFigures({
      netWorthCents: 6_000_000,
      wholes: [
        { id: "old", cents: 3_000_000, counted: [{ cents: 2_000_000 }, { cents: 1_000_000 }] },
      ],
      accounts: [],
      parts: {},
      chosenAll: new Set(),
    });
    expect(view.wholes.old).toMatchObject({ totalCents: 6_000_000, leftCents: 3_000_000 });
  });
});
