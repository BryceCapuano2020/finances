import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { chordTarget, paletteResults } from "./palette.ts";

const tx = (id: string, merchant: string): Transaction =>
  ({ id, merchant: asMerchant(merchant), date: "2030-12-01", amountCents: -500 }) as Transaction;
const transactions = [
  tx("1", "Corner Market"),
  tx("2", "Bluebird Coffee"),
  tx("3", "Corner Market"),
];

describe("paletteResults", () => {
  it("lists pages for an empty query", () => {
    const out = paletteResults("", transactions);
    expect(out.slice(0, 3).map((r) => r.label)).toEqual([
      "Spending Overview",
      "Spending Transactions",
      "Review",
    ]);
  });
  it("matches pages and actions by words", () => {
    const out = paletteResults("budg", transactions);
    expect(out[0]).toMatchObject({ kind: "page", href: "#/plan" });
    expect(paletteResults("review", transactions)[0]).toMatchObject({
      kind: "page",
      href: "#/review",
    });
  });
  it("finds merchants once and transactions under them", () => {
    const out = paletteResults("corner", transactions);
    const merchants = out.filter((r) => r.kind === "merchant");
    expect(merchants.length).toBe(1);
    expect(merchants[0]?.href).toBe("#/spending/transactions?q=Corner%20Market");
    expect(out.filter((r) => r.kind === "transaction").length).toBe(2);
    expect(out.find((r) => r.kind === "transaction")?.href).toContain("tx=");
  });
  it("returns nothing for a miss", () => {
    expect(paletteResults("zzzz", transactions)).toEqual([]);
  });
});

describe("chordTarget", () => {
  it("maps go-to keys", () => {
    expect(chordTarget("d")).toBe("#/spending");
    expect(chordTarget("t")).toBe("#/spending/transactions");
    expect(chordTarget("b")).toBe("#/plan");
    expect(chordTarget("q")).toBeNull();
  });
});
