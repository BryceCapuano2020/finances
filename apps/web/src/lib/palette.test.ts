import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { chordTarget, paletteResults } from "./palette.ts";

const tx = (id: string, merchant: string): Transaction =>
  ({ id, merchant, date: "2030-12-01", amountCents: -500 }) as Transaction;
const transactions = [
  tx("1", "Corner Market"),
  tx("2", "Bluebird Coffee"),
  tx("3", "Corner Market"),
];

describe("paletteResults", () => {
  it("lists pages for an empty query", () => {
    const out = paletteResults("", transactions);
    expect(out.slice(0, 3).map((r) => r.label)).toEqual(["Dashboard", "Accounts", "Transactions"]);
  });
  it("matches pages and actions by words", () => {
    const out = paletteResults("budg", transactions);
    expect(out[0]).toMatchObject({ kind: "page", href: "#/budget" });
    expect(paletteResults("review", transactions)[0]).toMatchObject({
      kind: "action",
      href: "#/transactions?review=1",
    });
  });
  it("finds merchants once and transactions under them", () => {
    const out = paletteResults("corner", transactions);
    const merchants = out.filter((r) => r.kind === "merchant");
    expect(merchants.length).toBe(1);
    expect(merchants[0]?.href).toBe("#/transactions?q=Corner%20Market");
    expect(out.filter((r) => r.kind === "transaction").length).toBe(2);
    expect(out.find((r) => r.kind === "transaction")?.href).toContain("tx=");
  });
  it("returns nothing for a miss", () => {
    expect(paletteResults("zzzz", transactions)).toEqual([]);
  });
});

describe("chordTarget", () => {
  it("maps go-to keys", () => {
    expect(chordTarget("d")).toBe("#/");
    expect(chordTarget("t")).toBe("#/transactions");
    expect(chordTarget("b")).toBe("#/budget");
    expect(chordTarget("q")).toBeNull();
  });
});
