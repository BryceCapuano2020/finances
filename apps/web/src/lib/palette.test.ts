import type { Account, Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import type { Transaction } from "./merchant.ts";
import { CHORDS, chordHash, ghostCompletion, paletteKey, paletteResults } from "./palette.ts";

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
  today: "2030-12-31",
  transactions,
  accounts: [{ id: "a1", name: "Everyday Checking 0000" } as Account],
  categories: [{ id: "c1", name: "Groceries" } as Category],
};

describe("paletteResults search folding", () => {
  const withNames = (names: string[]) => ({
    ...data,
    today: data.today,
    transactions: names.map((n, i) => tx(`n${i}`, n)),
  });
  it("finds non-Latin merchant names", () => {
    const out = paletteResults("日本料理店", withNames(["日本料理店 東京駅前本店"]));
    expect(out.some((r) => r.label.includes("日本料理店"))).toBe(true);
  });
  it("folds accents", () => {
    const out = paletteResults("zurich", withNames(["Zürich Café"]));
    expect(out.some((r) => r.label === "Zürich Café")).toBe(true);
  });
  it("gives each result a distinct label", () => {
    const labels = paletteResults("Groceries", data).map((r) => r.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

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
    expect(paletteResults("budg", data)[0]).toMatchObject({ kind: "page", href: "#/budget" });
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
    expect(found.map((r) => `${r.hint} ${r.amount?.text}`)).toEqual([
      "Mon, Dec 9 $13",
      "Sun, Dec 1 $5",
    ]);
    expect(found[0]?.href).toContain("tx=");
  });
  it("keeps a row the list finds by a hidden name when the bank wrote it too", () => {
    const renamed = {
      ...tx("r", "Work lunch"),
      sourceMerchant: "SQ CORNER CAFE",
      rawDescription: "SQ CORNER CAFE",
    } as unknown as Transaction;
    const out = paletteResults("corner cafe", { today: data.today, transactions: [renamed] });
    expect(out.filter((r) => r.kind === "transaction").map((r) => r.label)).toEqual(["Work lunch"]);
  });

  it("finds bank text after names, and says why", () => {
    const zelle = {
      ...tx("z", "Zelle", "2030-12-20"),
      rawDescription: "Zelle payment to Corner Person",
    } as Transaction;
    const found = paletteResults("corner", {
      ...data,
      transactions: [zelle, ...transactions],
    }).filter((r) => r.kind === "transaction");
    expect(found.map((r) => r.label)).toEqual(["Corner Market", "Corner Market", "Zelle"]);
    expect(found[2]?.why?.match).toBe("Corner");
    expect(found[0]?.why).toBeUndefined();
  });

  it("titles a Venmo payment by the person and finds it by name", () => {
    const venmo = {
      ...tx("v", "Venmo", "2030-12-03", -4000),
      rawDescription: "VENMO PAYMENT Riley Chen",
    } as Transaction;
    const out = paletteResults("riley", { today: data.today, transactions: [venmo] });
    expect(out.slice(0, 2)).toMatchObject([
      { kind: "person", label: "Riley Chen", href: "#/spending/person/Riley%20Chen" },
      { kind: "transaction", label: "Riley Chen" },
    ]);
    expect(
      paletteResults("venmo", { today: data.today, transactions: [venmo] }).some(
        (r) => r.kind === "merchant",
      ),
    ).toBe(false);
  });
  it("finds a Venmo payment by its source even when the merchant is the person", () => {
    const venmo = {
      ...tx("v", "Riley Chen", "2030-12-03", -4000),
      rawDescription: "VENMO PAYMENT Riley Chen",
    } as Transaction;
    const out = paletteResults("venmo", { today: data.today, transactions: [venmo] });
    expect(out[0]).toMatchObject({ kind: "transaction", label: "Riley Chen" });
  });
  it("lists one merchant for names that display the same", () => {
    const out = paletteResults("harbor", {
      today: data.today,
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
    expect(paletteResults("hide grocer", data)[0]?.command).toBeUndefined();
    expect(paletteResults("hide grocer", data)[0]?.label).toBe("Hide Groceries in Categories");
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

describe("go-to keys", () => {
  it("has no key for a retired page", () => {
    expect(CHORDS.map((c) => c.key)).not.toContain("o");
    expect(CHORDS.map((c) => c.target)).not.toContain("/plan");
    expect(CHORDS.find((c) => c.key === "b")).toMatchObject({ label: "Budget", target: "/budget" });
  });
});

describe("chordHash", () => {
  it("maps go-to keys and keeps the period where it applies", () => {
    expect(chordHash("d", "#/budget")).toBe("#/spending");
    expect(chordHash("c", "#/budget?p=month:2030-10-01")).toBe(
      "#/spending?view=cashflow&p=month:2030-10-01",
    );
    expect(chordHash("b", "#/spending?p=week:2030-12-02")).toBe("#/budget?p=week:2030-12-02");
    expect(chordHash("t", "#/spending?p=week:2030-12-02")).toBe("#/spending/transactions");
    expect(chordHash("i", "#/spending")).toBe("#/review");
    expect(chordHash("w", "#/spending")).toBe("#/wealth");
    expect(chordHash("q", "#/spending")).toBeNull();
    expect(chordHash("o", "#/spending")).toBeNull();
  });
});

describe("typo tolerance", () => {
  const restaurants = { ...data, categories: [{ id: "c9", name: "Restaurants" } as Category] };
  it("finds a category despite a missing letter or a swap", () => {
    expect(paletteResults("resturant", restaurants)[0]).toMatchObject({ label: "Restaurants" });
    expect(paletteResults("restuarant", restaurants)[0]).toMatchObject({ label: "Restaurants" });
  });
  it("finds a merchant despite a typo", () => {
    expect(paletteResults("bluebrid", data).some((r) => r.label === "Bluebird Coffee")).toBe(true);
  });
  it("does not match short or unrelated words", () => {
    expect(paletteResults("xyz", data)).toEqual([]);
    expect(paletteResults("suggest", data)).toEqual([]);
  });
});

describe("ghostCompletion", () => {
  it("completes from the first result that starts with the query", () => {
    const results = paletteResults("corn", data);
    expect(ghostCompletion("corn", results)).toBe("Corner Market");
  });
  it("is empty when nothing starts with the query or it already matches", () => {
    expect(ghostCompletion("resturant", paletteResults("resturant", data))).toBe("");
    expect(ghostCompletion("Corner Market", paletteResults("Corner Market", data))).toBe("");
    expect(ghostCompletion("", paletteResults("", data))).toBe("");
  });
});

describe("in place commands", () => {
  const rich = {
    today: data.today,
    transactions: transactions.map((t, i) => ({ ...t, categoryId: i === 1 ? "c2" : null })),
    accounts: [{ id: "a1", name: "Everyday Checking 0000" } as Account],
    categories: [
      { id: "c1", name: "Groceries" } as Category,
      { id: "c2", name: "Coffee" } as Category,
    ],
  };
  it("hides an account and a category in place by exact name", () => {
    expect(paletteResults("hide account everyday checking 0000", rich)[0]).toMatchObject({
      label: "Hide account Everyday Checking 0000",
      command: { type: "hide-account", id: "a1" },
    });
    expect(paletteResults("hide groceries", rich)[0]).toMatchObject({
      label: "Hide Groceries",
      command: { type: "hide-category", id: "c1" },
    });
  });
  it("ignores case and punctuation in an exact name", () => {
    expect(paletteResults("HIDE everyday-checking, 0000", rich).some((r) => r.command)).toBe(false);
    expect(paletteResults("hide account Everyday, Checking 0000", rich)[0]?.command).toMatchObject({
      type: "hide-account",
    });
  });
  it("offers no data command for a partial name", () => {
    expect(paletteResults("hide account everyday", rich).some((r) => r.command)).toBe(false);
    expect(paletteResults("hide grocer", rich).some((r) => r.command)).toBe(false);
    expect(paletteResults("hide grocer", rich)[0]).toMatchObject({
      href: "#/settings/categories?category=c1&focus=hide",
    });
    expect(paletteResults("move corner to groceries", rich).some((r) => r.command)).toBe(false);
    expect(paletteResults("merge coff into groceries", rich).some((r) => r.command)).toBe(false);
  });
  it("does not pick Coffee shops or Shopping for hide shop", () => {
    const shops = {
      ...rich,
      categories: [
        { id: "c5", name: "Coffee shops" } as Category,
        { id: "c6", name: "Shopping" } as Category,
      ],
    };
    expect(paletteResults("hide shop", shops).some((r) => r.command)).toBe(false);
  });
  it("offers no command when two names squash the same", () => {
    const twins = {
      ...rich,
      categories: [
        { id: "c7", name: "Bars, Drugs" } as Category,
        { id: "c8", name: "Bars Drugs" } as Category,
      ],
    };
    expect(paletteResults("hide bars drugs", twins).some((r) => r.command)).toBe(false);
  });
  it("merges one category into another", () => {
    expect(paletteResults("merge coffee into groceries", rich)[0]).toMatchObject({
      label: "Merge Coffee into Groceries",
      command: { type: "merge-category", fromId: "c2", intoId: "c1" },
    });
  });
  it("recategorizes every row of a merchant", () => {
    expect(paletteResults("recategorize corner market to groceries", rich)[0]).toMatchObject({
      label: "Recategorize Corner Market to Groceries",
      hint: "2 transactions",
      command: { type: "recategorize", ids: ["1", "3"], categoryId: "c1" },
    });
  });
  it("offers nothing for an unknown target", () => {
    expect(paletteResults("recategorize zzzz to groceries", rich).some((r) => r.command)).toBe(
      false,
    );
  });
});
