import type { Account, Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant, type Transaction } from "./merchant.ts";
import { chordHash, paletteKey, paletteResults } from "./palette.ts";

const tx = (id: string, merchant: string, date = "2030-12-01", amountCents = -500): Transaction =>
  ({
    id,
    merchant: asMerchant(merchant),
    date,
    amountCents,
    rawDescription: "",
    accountId: "a",
  }) as Transaction;
const transactions = [
  tx("1", "Corner Market"),
  tx("2", "Bluebird Coffee"),
  tx("3", "Corner Market", "2030-12-09", -1250),
];
const data = {
  transactions,
  accounts: [{ id: "a1", name: "Everyday Checking 0000" } as Account],
  categories: [{ id: "c1", name: "Groceries" } as Category],
};

describe("paletteResults", () => {
  it("lists pages for an empty query", () => {
    const out = paletteResults("", data);
    expect(out.slice(0, 3).map((r) => r.label)).toEqual([
      "Spending Overview",
      "Spending Transactions",
      "Review",
    ]);
  });
  it("matches pages by words", () => {
    expect(paletteResults("budg", data)[0]).toMatchObject({ kind: "page", href: "#/plan" });
    expect(paletteResults("review", data)[0]).toMatchObject({ kind: "page", href: "#/review" });
  });
  it("matches page names without spaces and by old names", () => {
    expect(paletteResults("cashflow", data)[0]).toMatchObject({
      href: "#/spending?view=cashflow",
    });
    expect(paletteResults("net worth", data)[0]).toMatchObject({ href: "#/wealth" });
    expect(paletteResults("dashboard", data)[0]).toMatchObject({ href: "#/spending" });
  });
  it("offers no page for review or budget actions", () => {
    const labels = paletteResults("review", data).map((r) => r.label);
    expect(labels).not.toContain("Review transactions");
    expect(paletteResults("suggest", data)).toEqual([]);
  });
  it("finds categories and accounts", () => {
    expect(paletteResults("grocer", data)[0]).toMatchObject({
      kind: "category",
      href: "#/spending/transactions?cat=c1",
    });
    expect(paletteResults("checking", data)[0]).toMatchObject({ kind: "account" });
  });
  it("finds merchants once and transactions under them, newest first", () => {
    const out = paletteResults("corner", data);
    const merchants = out.filter((r) => r.kind === "merchant");
    expect(merchants.length).toBe(1);
    expect(merchants[0]?.href).toBe("#/spending/transactions?q=Corner%20Market");
    const found = out.filter((r) => r.kind === "transaction");
    expect(found.map((r) => r.hint)).toEqual(["Mon, Dec 9 -$12.50", "Sun, Dec 1 -$5.00"]);
    expect(found[0]?.href).toContain("tx=");
  });
  it("titles a Venmo payment by the person and finds it by name", () => {
    const venmo = {
      ...tx("v", "Venmo", "2030-12-03", -4000),
      rawDescription: "VENMO PAYMENT Riley Chen",
    } as Transaction;
    const out = paletteResults("riley", { transactions: [venmo] });
    expect(out[0]).toMatchObject({ kind: "transaction", label: "Riley Chen" });
    expect(
      paletteResults("venmo", { transactions: [venmo] }).some((r) => r.kind === "merchant"),
    ).toBe(false);
  });
  it("finds a Venmo payment by its source even when the merchant is the person", () => {
    const venmo = {
      ...tx("v", "Riley Chen", "2030-12-03", -4000),
      rawDescription: "VENMO PAYMENT Riley Chen",
    } as Transaction;
    const out = paletteResults("venmo", { transactions: [venmo] });
    expect(out[0]).toMatchObject({ kind: "transaction", label: "Riley Chen" });
  });
  it("lists one merchant for names that display the same", () => {
    const out = paletteResults("harbor", {
      transactions: [
        tx("a", "TST* HARBOR RAMEN"),
        tx("b", "Harbor Ramen", "2030-12-02"),
        tx("c", "harbor ramen", "2030-12-03"),
      ],
    });
    const merchants = out.filter((r) => r.kind === "merchant");
    expect(merchants.map((m) => m.label)).toEqual(["Harbor Ramen"]);
  });
  it("sends an account result to that account's transactions", () => {
    expect(paletteResults("checking", data)[0]).toMatchObject({
      href: "#/spending/transactions?acct=a1",
    });
  });
  it("gives every result a distinct key", () => {
    const two = {
      ...data,
      accounts: [
        { id: "a1", name: "Everyday Checking 0000" },
        { id: "a2", name: "Everyday Checking 1111" },
      ] as Account[],
    };
    const keys = paletteResults("checking", two).map(paletteKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("finds settings pages and the controls inside them", () => {
    expect(paletteResults("reconnect", data)[0]).toMatchObject({
      kind: "setting",
      href: "#/settings/connections?focus=reconnect",
    });
    expect(paletteResults("hide grocer", data)[0]).toMatchObject({
      kind: "setting",
      href: "#/settings/categories?category=c1&focus=hide",
    });
    expect(paletteResults("merge grocer", data)[0]).toMatchObject({
      href: "#/settings/categories?category=c1&focus=merge",
    });
    expect(paletteResults("view settings", data)[0]).toMatchObject({
      href: "#/spending?focus=customize",
    });
    expect(paletteResults("customize", data)[0]).toMatchObject({
      href: "#/spending?focus=customize",
    });
  });
  it("returns nothing for a miss", () => {
    expect(paletteResults("zzzz", data)).toEqual([]);
  });
});

describe("chordHash", () => {
  it("maps go-to keys and keeps the period where it applies", () => {
    expect(chordHash("d", "#/plan")).toBe("#/spending");
    expect(chordHash("c", "#/plan?p=month:2030-10-01")).toBe(
      "#/spending?view=cashflow&p=month:2030-10-01",
    );
    expect(chordHash("b", "#/spending?p=week:2030-12-02")).toBe("#/plan?p=week:2030-12-02");
    expect(chordHash("t", "#/spending?p=week:2030-12-02")).toBe("#/spending/transactions");
    expect(chordHash("i", "#/spending")).toBe("#/review");
    expect(chordHash("w", "#/spending")).toBe("#/wealth");
    expect(chordHash("q", "#/spending")).toBeNull();
  });
});
