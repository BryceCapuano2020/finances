import { describe, expect, it } from "vitest";
import type { Category, Transaction, TransactionQuery } from "../domain.ts";
import { bankHits, filterTransactions } from "./list-filter.ts";

const categories = [{ id: "dine", name: "Restaurants" }] as Category[];

const row = (id: string, merchant: string, rawDescription: string, extra = {}) =>
  ({
    id,
    date: "2030-01-10",
    amountCents: -2_500,
    reviewed: true,
    accountId: "a1",
    categoryId: "dine",
    notes: "",
    merchant,
    rawDescription,
    ...extra,
  }) as Transaction;

const rows = [
  row("zelle", "Zelle", "Zelle payment to Riley Example Conf# 00AB"),
  row("named", "Riley Cafe", "RILEY CAFE 12"),
  row("noted", "Corner Market", "CORNER MARKET RILEY ST", { notes: "lunch with riley" }),
  row("other", "Corner Market", "CORNER MARKET 12"),
];

const ids = (text: string) => filterTransactions(rows, { text }, categories).map((t) => t.id);
const hits = (text: string) => bankHits(rows, text, categories);

describe("search in the bank's text", () => {
  it("finds a person named only in the bank's text", () => {
    expect(ids("riley example")).toEqual(["zelle"]);
    expect(ids("  Riley Example ")).toEqual(["zelle"]);
  });

  it("says why only for a row no shown text finds", () => {
    expect(ids("riley")).toEqual(["zelle", "named", "noted"]);
    expect([...hits("riley").keys()]).toEqual(["zelle"]);
  });

  it("cuts the text around the hit and keeps the bank's case", () => {
    expect(hits("RILEY EXAMPLE").get("zelle")).toEqual({
      before: "…payment to ",
      match: "Riley Example",
      after: " Conf# 00AB",
    });
    expect(hits("zelle payment").size).toBe(1);
    expect(hits("zelle payment").get("zelle")?.before).toBe("");
  });

  it("says nothing for blank text, an amount hit or the title a list shows", () => {
    expect(hits("").size).toBe(0);
    expect(hits("   ").size).toBe(0);
    const priced = [row("priced", "Shop", "SHOP 25 MAIN")];
    expect(bankHits(priced, "25", categories).size).toBe(0);
    expect(bankHits(rows, "riley", categories, { titleOf: () => "Riley" }).size).toBe(0);
  });

  it("takes a row with no bank text", () => {
    const manual = [{ ...row("manual", "Cash", ""), rawDescription: undefined }] as never[];
    expect(filterTransactions(manual, { text: "cash" }, categories)).toHaveLength(1);
    expect(filterTransactions(manual, { text: "riley" }, categories)).toHaveLength(0);
  });

  it("keeps the snippet in place when lowercasing changes the length", () => {
    const dotted = [row("i", "Kafe", "İİİİ KAFE Riley Example Ref 9")];
    expect(bankHits(dotted, "riley example", categories).get("i")?.match).toBe("Riley Example");
  });

  it("takes a search character literally", () => {
    const starred = [row("s", "Shop", "SQ *CORNER (2)")];
    expect(bankHits(starred, "*corner (", categories).get("s")?.match).toBe("*CORNER (");
  });

  it("leaves the bank's text out of an amount search", () => {
    const numbered = [row("n", "Shop", "SHOP CONF 4250991")];
    expect(filterTransactions(numbered, { text: "42" }, categories)).toEqual([]);
    expect(bankHits(numbered, "42", categories).size).toBe(0);
  });

  it("matches the bank's text only from the start of a word", () => {
    const vegas = [row("v", "Grand Hotel", "GRAND HOTEL LAS VEGAS SQ*GASWORKS")];
    expect(filterTransactions(vegas, { text: "egas" }, categories)).toEqual([]);
    expect(bankHits(vegas, "gas", categories).get("v")?.match).toBe("GAS");
    expect(bankHits(vegas, "gas", categories).get("v")?.after).toBe("WORKS");
    const inside = [row("i", "Hotel", "LAS VEGAS")];
    expect(filterTransactions(inside, { text: "gas" }, categories)).toEqual([]);
    expect(filterTransactions(rows, { text: "riley" }, categories).map((t) => t.id)).toContain(
      "zelle",
    );
  });

  it("leaves the bank's text out when asked", () => {
    const found = filterTransactions(rows, { text: "riley" }, categories, { bankText: false });
    expect(found.map((t) => t.id)).toEqual(["named", "noted"]);
  });
});

describe("split rows", () => {
  const kinds = [
    { id: "dine", name: "Restaurants", kind: "expense" },
    { id: "home", name: "Household", kind: "expense" },
    { id: "moved", name: "Transfers", kind: "transfer" },
  ] as Category[];
  const split = row("split", "Big Store", "BIG STORE", {
    categoryId: "moved",
    splits: [
      { categoryId: "home", amountCents: -2_000 },
      { categoryId: null, amountCents: -500 },
    ],
  });
  const found = (query: TransactionQuery) => filterTransactions([split], query, kinds).length;

  it("are found by any line's category, not the one they had before", () => {
    expect(found({ categoryIds: ["home"] })).toBe(1);
    expect(found({ categoryIds: [""] })).toBe(1);
    expect(found({ categoryIds: ["moved"] })).toBe(0);
    expect(found({ categoryIds: ["dine"] })).toBe(0);
  });

  it("are found by the name of any line's category", () => {
    expect(found({ text: "household" })).toBe(1);
    expect(found({ text: "transfers" })).toBe(0);
    const both = {
      ...split,
      splits: [split.splits?.[0], { categoryId: "dine", amountCents: -500 }],
    };
    expect(
      filterTransactions([both as Transaction], { text: "household restaurants" }, kinds),
    ).toEqual([]);
  });

  it("have a direction unless every line is a transfer", () => {
    expect(found({ direction: "out" })).toBe(1);
    expect(found({ direction: "in" })).toBe(0);
    const moved = { ...split, splits: [{ categoryId: "moved", amountCents: -2_500 }] };
    expect(filterTransactions([moved], { direction: "out" }, kinds)).toEqual([]);
  });
});

describe("split rows and amounts", () => {
  const split = row("split", "Big Store", "BIG STORE", {
    splits: [
      { categoryId: "dine", amountCents: -2_000 },
      { categoryId: "home", amountCents: -500 },
    ],
  });
  const found = (query: TransactionQuery) => filterTransactions([split], query, categories).length;

  it("are found by the whole amount or any part", () => {
    for (const cents of [2_500, 2_000, 500]) {
      expect(found({ minCents: cents, maxCents: cents })).toBe(1);
      expect(found({ text: (cents / 100).toFixed(2) })).toBe(1);
    }
    expect(found({ minCents: 900, maxCents: 900 })).toBe(0);
    expect(found({ text: "9.00" })).toBe(0);
  });

  it("need one amount that meets both ends of a range", () => {
    expect(found({ minCents: 600, maxCents: 1_900 })).toBe(0);
    expect(found({ minCents: 2_600 })).toBe(0);
    expect(found({ maxCents: 400 })).toBe(0);
  });
});
