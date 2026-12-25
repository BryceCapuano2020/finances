import { describe, expect, it } from "vitest";
import { boundaryOf, FLOW_TYPES } from "./flow-types.ts";

const DOCUMENTED: Record<string, string[]> = {
  buy: [
    "assignment",
    "contribution",
    "buy",
    "buy to cover",
    "dividend reinvestment",
    "interest reinvestment",
    "long-term capital gain reinvestment",
    "short-term capital gain reinvestment",
  ],
  sell: ["distribution", "exercise", "sell", "sell short"],
  cancel: [],
  cash: [
    "account fee",
    "contribution",
    "deposit",
    "dividend",
    "interest",
    "legal fee",
    "long-term capital gain",
    "management fee",
    "margin expense",
    "non-qualified dividend",
    "non-resident tax",
    "pending credit",
    "pending debit",
    "qualified dividend",
    "short-term capital gain",
    "tax",
    "tax withheld",
    "transfer fee",
    "trust fee",
    "unqualified gain",
    "withdrawal",
  ],
  fee: [
    "account fee",
    "adjustment",
    "dividend",
    "interest",
    "interest receivable",
    "long-term capital gain",
    "legal fee",
    "management fee",
    "margin expense",
    "non-qualified dividend",
    "non-resident tax",
    "qualified dividend",
    "return of principal",
    "short-term capital gain",
    "tax",
    "tax withheld",
    "transfer fee",
    "trust fee",
    "unqualified gain",
  ],
  transfer: [
    "assignment",
    "adjustment",
    "exercise",
    "expire",
    "merger",
    "request",
    "send",
    "spin off",
    "split",
    "trade",
    "transfer",
  ],
};

describe("what Plaid's investment rows do to an account", () => {
  it("decides every type and subtype Plaid lists, and no other", () => {
    const listed = Object.entries(DOCUMENTED).flatMap(([type, all]) =>
      all.map((subtype) => `${type}/${subtype}`),
    );
    const decided = Object.entries(FLOW_TYPES).flatMap(([type, all]) =>
      Object.keys(all).map((subtype) => `${type}/${subtype}`),
    );
    expect(decided.sort()).toEqual([...listed, "cash/distribution"].sort());
  });

  it.each([
    ["buy", "contribution", "in"],
    ["cash", "contribution", "in"],
    ["cash", "deposit", "in"],
    ["sell", "distribution", "out"],
    ["cash", "withdrawal", "out"],
    ["transfer", "transfer", "either"],
    ["transfer", "send", "either"],
    ["cash", "dividend", "inside"],
    ["cash", "tax withheld", "inside"],
    ["fee", "account fee", "inside"],
    ["fee", null, "inside"],
    ["cash", "pending credit", "unknown"],
    ["transfer", "request", "unknown"],
    ["buy", null, "unknown"],
    ["cash", "stock bonus", "unknown"],
    ["gift", "gift", "unknown"],
    [null, null, "unknown"],
    ["cash", "constructor", "unknown"],
  ])("%s / %s is %s", (type, subtype, boundary) => {
    expect(boundaryOf(type, subtype)).toBe(boundary);
  });
});
