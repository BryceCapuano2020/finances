import { describe, expect, it } from "vitest";
import {
  closeAmounts,
  isWholeMatch,
  leavesMoneyOut,
  linkWorth,
  type Replacement,
  replacedShownCents,
  replacementFigures,
} from "./replacement.ts";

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
    expect(figures([]).netWorth).toEqual({
      now: 6_000_000,
      after: 9_000_000,
      difference: 3_000_000,
    });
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
    expect(view.netWorth).toEqual({ now: 6_000_000, after: 6_000_000, difference: 0 });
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

  it("changes nothing for a matched account the bank sent no balance for", () => {
    const view = figures([], [], [{ id: "a", cents: null, insteadOfCents: 2_000_000 }]);
    expect(view.netWorth.difference).toBe(0);
  });

  it("changes nothing for an account matched to a hidden one", () => {
    const view = figures([], [], [{ id: "a", cents: 2_000_000, insteadOfCents: null }]);
    expect(view.netWorth.difference).toBe(0);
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

describe("amounts close enough to offer a match", () => {
  const close = (after: number, importedOn?: string) =>
    closeAmounts(6_000_000, after, importedOn, "2030-11-20");

  it.each([
    ["5 percent over", 6_300_000, undefined, true],
    ["a cent past 5 percent over", 6_300_001, undefined, false],
    ["5 percent under", 5_700_000, undefined, true],
    ["a cent past 5 percent under", 5_699_999, undefined, false],
    ["past 5 percent, a week old", 6_300_001, "2030-11-13", false],
    ["10 percent, older than a week", 6_600_000, "2030-11-12", true],
    ["a cent past 10 percent", 6_600_001, "2030-11-12", false],
    ["10 percent under, older than a week", 5_400_000, "2030-11-12", true],
    ["a cent past 10 percent under", 5_399_999, "2030-11-12", false],
  ])("%s", (_, after, importedOn, expected) => {
    expect(close(after, importedOn)).toBe(expected);
  });
});

describe("a ticked account that is the imported one", () => {
  const old = { cents: 6_000_000, asOf: "2030-11-19", counted: [] as { cents: number }[] };
  const one = [{ cents: 6_100_000 }];
  const is = (ticked: { cents: number | null }[], all: boolean, whole = old) =>
    isWholeMatch(whole, ticked, all, "2030-11-20");

  it("is a match when it is the only one, that was all and the amounts are close", () => {
    expect(is([{ cents: 5_900_000 }], true)).toBe(true);
  });

  it("needs no answer when nothing is left", () => {
    expect(is(one, false)).toBe(true);
  });

  it.each([
    ["more is to come", [{ cents: 5_900_000 }], false, old],
    ["two are ticked", [{ cents: 3_000_000 }, { cents: 3_000_000 }], true, old],
    ["the amounts are far apart", [{ cents: 2_000_000 }], true, old],
    ["parts were counted before", one, true, { ...old, counted: [{ cents: 1 }] }],
    ["the bank has sent no balance", [{ cents: null }], true, old],
  ])("is not when %s", (_, ticked, all, whole) => {
    expect(is(ticked, all, whole)).toBe(false);
  });
});

describe("net worth for the picks of a link", () => {
  const read = {
    netWorthCents: 6_000_000,
    earlierCents: { old: 6_000_000 },
    wholes: [{ id: "old", cents: 6_000_000 }],
    accounts: [{ plaidAccount: "a", cents: 5_900_000 }],
  };

  it.each([
    ["a match", { matches: { a: "old" } }],
    ["a part where that was all", { matches: { a: null }, parts: { a: "old" }, finished: ["old"] }],
  ])("is the same for %s", (_, picks) => {
    expect(linkWorth(read, picks).netWorth).toEqual({
      now: 6_000_000,
      after: 5_900_000,
      difference: -100_000,
    });
  });
});

describe("choices that would take what is left out of an imported account", () => {
  const whole = { id: "w", cents: 6_000_000, asOf: "2030-11-19" };
  const old = { ...whole, asOf: "2030-11-01" };
  const says = (cents: number, choices: Parameters<typeof leavesMoneyOut>[2], of = whole) =>
    leavesMoneyOut([of], [{ id: "a", cents }], choices, "2030-11-20");
  const all = { matches: {}, parts: { a: "w" }, finished: ["w"] };
  const matched = { matches: { a: "w" } };

  it.each([
    ["just within 5%", 5_700_000, whole, false],
    ["just past 5%", 5_699_999, whole, true],
    ["just within 10% of an old import", 5_400_000, old, false],
    ["just past 10% of an old import", 5_399_999, old, true],
    ["more than the whole", 9_000_000, whole, false],
  ])("is decided by how close the amounts are: %s", (_, cents, of, held) => {
    expect(says(cents, all, of)).toBe(held);
    expect(says(cents, matched, of)).toBe(held);
  });

  it("is so for two parts short of the whole, however near", () => {
    const two = [
      { id: "a", cents: 3_000_000 },
      { id: "b", cents: 2_900_000 },
    ];
    const choices = { matches: {}, parts: { a: "w", b: "w" }, finished: ["w"] };
    expect(leavesMoneyOut([whole], two, choices, "2030-11-20")).toBe(true);
  });

  it("is not so while more is to come, or for a new account", () => {
    expect(says(1_000_000, { matches: {}, parts: { a: "w" } })).toBe(false);
    expect(says(1_000_000, { matches: { a: null } })).toBe(false);
  });
});

describe("the Replaced figure", () => {
  const shown = (taken: number, whole: boolean) => {
    const figures = replacementFigures({
      netWorthCents: 1_000_040,
      wholes: [{ id: "old", cents: 1_000_040, counted: [{ cents: 500_040 }] }],
      accounts: [{ id: "a", cents: taken }],
      parts: { a: "old" },
      chosenAll: new Set(),
    }).wholes.old;
    return figures && replacedShownCents(figures, whole);
  };

  it("adds what replaced it earlier to what replaces it now", () => {
    expect(shown(300_030, false)).toBe(800_070);
  });

  it("is never more than the account held", () => {
    expect(shown(2_000_000, false)).toBe(1_500_080);
  });

  it("is Balance less Not replaced as shown in whole dollars", () => {
    expect(shown(300_030, true)).toBe(800_100);
  });
});
