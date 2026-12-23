import { describe, expect, it } from "vitest";
import { importedTwins, maskOf, matchAccounts, nothingToMatch } from "./match-accounts.ts";
import type { MatchableAccount } from "./types.ts";

const account = (over: Partial<MatchableAccount>): MatchableAccount => ({
  id: "x",
  name: "Account",
  institution: "Sample Bank",
  type: "cash",
  mask: null,
  balance_cents: 0,
  ...over,
});

describe("maskOf", () => {
  it.each([
    ["Rewards Card (...4821)", "4821"],
    ["Checking •7310", "7310"],
    ["Savings ...0042", "0042"],
    ["Card x5512", "5512"],
    ["Everyday Checking", null],
  ])("reads %s", (name, mask) => {
    expect(maskOf(account({ name }))).toBe(mask);
  });

  it("prefers the stored mask", () => {
    expect(maskOf(account({ name: "Card (...1111)", mask: "2222" }))).toBe("2222");
  });
});

describe("matchAccounts", () => {
  it("is sure when one open account shares institution, type and mask", () => {
    const plaid = [account({ id: "p1", name: "Rewards Card", type: "credit", mask: "4821" })];
    const monarch = [
      account({ id: "m1", name: "Rewards Card (...4821)", type: "credit" }),
      account({ id: "m2", name: "Checking (...9000)" }),
    ];
    expect(matchAccounts(plaid, monarch)).toEqual([{ kind: "sure", plaid: "p1", monarch: "m1" }]);
  });

  it("calls two same-type cards at one bank ambiguous, closest balance first", () => {
    const plaid = [account({ id: "p1", type: "credit", balance_cents: -9_000 })];
    const monarch = [
      account({ id: "m1", name: "Card One", type: "credit", balance_cents: -50_000 }),
      account({ id: "m2", name: "Card Two", type: "credit", balance_cents: -9_100 }),
    ];
    expect(matchAccounts(plaid, monarch)).toEqual([
      { kind: "ambiguous", plaid: "p1", candidates: ["m2", "m1"] },
    ]);
  });

  it("uses the mask to settle two same-type cards", () => {
    const plaid = [account({ id: "p1", type: "credit", mask: "1234" })];
    const monarch = [
      account({ id: "m1", name: "Card (...9999)", type: "credit" }),
      account({ id: "m2", name: "Card (...1234)", type: "credit" }),
    ];
    expect(matchAccounts(plaid, monarch)).toEqual([{ kind: "sure", plaid: "p1", monarch: "m2" }]);
  });

  it("drops a candidate whose mask differs", () => {
    const plaid = [account({ id: "p1", mask: "1234" })];
    const monarch = [account({ id: "m1", name: "Checking (...9999)" })];
    expect(matchAccounts(plaid, monarch)).toEqual([{ kind: "new", plaid: "p1" }]);
  });

  it("calls an account with no candidate new", () => {
    const plaid = [account({ id: "p1", institution: "Other Credit Union" })];
    const monarch = [account({ id: "m1" }), account({ id: "m2", type: "credit" })];
    expect(matchAccounts(plaid, [...monarch, account({ id: "m3", type: "investment" })])).toEqual([
      { kind: "new", plaid: "p1" },
    ]);
  });

  it("matches institutions loosely", () => {
    const plaid = [account({ id: "p1", institution: "Sample Bank N.A." })];
    const monarch = [account({ id: "m1", institution: "sample bank" })];
    expect(matchAccounts(plaid, monarch)).toEqual([{ kind: "sure", plaid: "p1", monarch: "m1" }]);
  });

  it("makes both ambiguous when two bank accounts claim one account", () => {
    const plaid = [account({ id: "p1" }), account({ id: "p2" })];
    const monarch = [account({ id: "m1" })];
    expect(matchAccounts(plaid, monarch)).toEqual([
      { kind: "ambiguous", plaid: "p1", candidates: ["m1"] },
      { kind: "ambiguous", plaid: "p2", candidates: ["m1"] },
    ]);
  });

  it("breaks name ties by shared words", () => {
    const plaid = [account({ id: "p1", name: "Travel Rewards", balance_cents: 100 })];
    const monarch = [
      account({ id: "m1", name: "Cash Back", balance_cents: 100 }),
      account({ id: "m2", name: "Travel Card", balance_cents: 100 }),
    ];
    expect(matchAccounts(plaid, monarch)).toEqual([
      { kind: "ambiguous", plaid: "p1", candidates: ["m2", "m1"] },
    ]);
  });
});

describe("the same account from two sources", () => {
  const mine = (over: Partial<MatchableAccount>) =>
    account({ id: "p1", name: "Checking", mask: "1111", ...over });
  const imported = (over: Partial<MatchableAccount>) =>
    account({ id: "m1", name: "Checking (...1111)", ...over });
  const sure = [{ kind: "sure", plaid: "p1", monarch: "m1" }];
  const ask = [{ kind: "ambiguous", plaid: "p1", candidates: ["m1"] }];

  it.each(["U.S. Bank", "TD Bank", "M&T Bank", "Bank", "Sample Bank"])(
    "matches %s to itself",
    (institution) => {
      expect(matchAccounts([mine({ institution })], [imported({ institution })])).toEqual(sure);
    },
  );

  it("matches a short name whatever its punctuation", () => {
    const plaid = [mine({ institution: "US Bank" })];
    expect(matchAccounts(plaid, [imported({ institution: "U.S. Bank" })])).toEqual(sure);
  });

  it("asks when only type and last four agree", () => {
    const plaid = [mine({ institution: "Citibank Online" })];
    const monarch = [imported({ institution: "Citi" })];
    expect(matchAccounts(plaid, monarch)).toEqual(ask);
    expect(nothingToMatch(plaid, monarch)).toBe(false);
  });

  it("keeps a same-bank match ahead of one at another bank", () => {
    const monarch = [imported({}), imported({ id: "m2", institution: "Other Credit Union" })];
    expect(matchAccounts([mine({})], monarch)).toEqual(sure);
  });

  it("offers an account that imported with no known type", () => {
    expect(matchAccounts([mine({})], [imported({ type: "other" })])).toEqual(sure);
  });

  it("does not offer an untyped account without the same last four", () => {
    const monarch = [imported({ type: "other", name: "Car" })];
    expect(matchAccounts([mine({})], monarch)).toEqual([{ kind: "new", plaid: "p1" }]);
  });
});

describe("nothingToMatch", () => {
  const card = account({ id: "p1", name: "Rewards Card", type: "credit", mask: "4821" });

  it("is true with no Monarch account at all", () => {
    expect(nothingToMatch([card], [])).toBe(true);
  });

  it("is true when every Monarch account is at another bank or type", () => {
    const other = [
      account({ id: "m1", institution: "Other Credit Union", type: "credit" }),
      account({ id: "m2", type: "cash" }),
    ];
    expect(nothingToMatch([card], other)).toBe(true);
  });

  it("is false when any Monarch account fits, open, closed or already linked alike", () => {
    expect(nothingToMatch([card], [account({ id: "m1", type: "credit", mask: "4821" })])).toBe(
      false,
    );
    expect(nothingToMatch([card], [account({ id: "m1", type: "credit", mask: "9999" })])).toBe(
      true,
    );
    expect(nothingToMatch([card], [account({ id: "m1", type: "credit", mask: null })])).toBe(false);
  });

  it("is false when one of several accounts fits", () => {
    const plaid = [card, account({ id: "p2", name: "Checking", type: "cash", mask: "7310" })];
    const monarch = [account({ id: "m1", type: "cash", mask: "7310" })];
    expect(nothingToMatch(plaid, monarch)).toBe(false);
  });

  it("is true for an empty item", () => {
    expect(nothingToMatch([], [account({ id: "m1" })])).toBe(true);
  });
});

describe("importedTwins", () => {
  const account = (id: string, mask: string | null) => ({
    id,
    name: id,
    institution: "Sample Bank",
    type: "cash" as const,
    mask,
    balance_cents: 100,
  });

  it("judges each arriving account on its own", () => {
    const arriving = [account("a", "1111"), account("b", "2222"), account("c", "1111")];
    expect(importedTwins(arriving, [account("old", "1111")])).toEqual(["a", "c"]);
  });

  it("counts an account that could be any of several", () => {
    const earlier = [account("x", null), account("y", null)];
    expect(importedTwins([account("a", "1111")], earlier)).toEqual(["a"]);
  });
});
