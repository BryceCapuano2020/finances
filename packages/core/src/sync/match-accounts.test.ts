import { describe, expect, it } from "vitest";
import { maskOf, matchAccounts, nothingToMatch } from "./match-accounts.ts";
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
