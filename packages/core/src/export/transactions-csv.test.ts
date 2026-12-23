import { describe, expect, it } from "vitest";
import type { Account, Category, Transaction } from "../domain.ts";
import { transactionsCsv } from "./transactions-csv.ts";

const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: "Test Checking",
  institution: "Test Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 0,
  updatedAt: "2030-01-01T00:00:00Z",
  mask: "0001",
  ...over,
});

const category = (id: string, name: string): Category => ({
  id,
  name,
  group: "g",
  kind: "expense",
  variability: null,
  rollover: false,
  emoji: "x",
  disabled: false,
});

const tx = (id: string, over: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "a",
  date: "2030-03-02",
  amountCents: -1250,
  merchant: "Test Cafe",
  rawDescription: "TEST CAFE 1",
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

const parse = (csv: string) => {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i] as string;
    const row = rows.at(-1) as string[];
    if (quoted && c === '"' && csv[i + 1] === '"') row[row.length - 1] += csv.charAt(++i);
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === ",") row.push("");
    else if (!quoted && c === "\r" && csv[i + 1] === "\n") {
      i++;
      rows.push([""]);
    } else row[row.length - 1] += c;
  }
  return rows.slice(0, -1);
};

const csv = (transactions: Transaction[], accounts = [account("a")]) =>
  parse(
    transactionsCsv({
      transactions,
      accounts,
      categories: [category("food", "Food"), category("fun", "Fun")],
      tags: [
        { id: "t1", name: "trip" },
        { id: "t2", name: "work" },
      ],
    }),
  );

const body = (transactions: Transaction[]) => csv(transactions).slice(1);
const column = (rows: string[][], at: number) => rows.map((r) => r[at]);

describe("transactionsCsv", () => {
  it("writes only the header for no rows", () => {
    expect(csv([])).toEqual([
      ["Date", "Merchant", "Category", "Account", "Original Statement", "Notes", "Amount", "Tags"],
    ]);
  });

  it("writes one posted row in the column order", () => {
    expect(body([tx("1", { notes: "n", tagIds: ["t1", "t2"] })])).toEqual([
      [
        "2030-03-02",
        "Test Cafe",
        "Food",
        "Test Bank 0001",
        "TEST CAFE 1",
        "n",
        "-12.50",
        "trip, work",
      ],
    ]);
  });

  it("leaves pending rows out and keeps excluded, repeated and hidden account rows", () => {
    const rows = csv(
      [
        tx("1"),
        tx("2"),
        tx("3", { pending: true }),
        tx("4", { countAsSpending: false }),
        tx("5", { accountId: "h" }),
      ],
      [account("a"), account("h", { hidden: true, mask: "0001" })],
    ).slice(1);
    expect(rows).toHaveLength(4);
  });

  it("sorts newest first, then by id", () => {
    const rows = body([
      tx("b", { merchant: "B" }),
      tx("c", { merchant: "C", date: "2030-03-03" }),
      tx("a", { merchant: "A" }),
    ]);
    expect(column(rows, 1)).toEqual(["C", "A", "B"]);
  });

  it("writes signed amounts with two places", () => {
    const amounts = [-1, -99, -100, 44800, 0, -100000005];
    const rows = body(amounts.map((amountCents, i) => tx(`${i}`, { amountCents })));
    expect(column(rows, 6)).toEqual(["-0.01", "-0.99", "-1.00", "448.00", "0.00", "-1000000.05"]);
  });

  it("writes one line per split line that sums to the row", () => {
    const rows = body([
      tx("1", {
        amountCents: -1000,
        splits: [
          { categoryId: "food", amountCents: -301 },
          { categoryId: null, amountCents: -699 },
        ],
      }),
    ]);
    expect(rows.map((r) => [r[2], r[6]])).toEqual([
      ["Food", "-3.01"],
      ["", "-6.99"],
    ]);
  });

  it("writes the whole row when stored split lines cannot sum to it", () => {
    const rows = body([
      tx("1", {
        amountCents: -100,
        splits: [
          { categoryId: "fun", amountCents: -300 },
          { categoryId: "fun", amountCents: -100 },
        ],
      }),
    ]);
    expect(rows.map((r) => [r[2], r[6]])).toEqual([["Food", "-1.00"]]);
  });

  it("guards formulas in every text cell but not in amounts", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
      const evil = `${start}SUM(A1)`;
      const [row] = csv(
        [tx("1", { merchant: evil, rawDescription: evil, notes: evil, tagIds: ["t"] })],
        [account("a", { userName: "=x" })],
      ).slice(1) as [string[]];
      expect([row[1], row[4], row[5]]).toEqual([`'${evil}`, `'${evil}`, `'${evil}`]);
      expect(row[3]).toBe("'=x");
      expect(row[6]).toBe("-12.50");
    }
  });

  it("guards category and tag names", () => {
    const out = parse(
      transactionsCsv({
        transactions: [tx("1", { categoryId: "c", tagIds: ["t"] })],
        accounts: [],
        categories: [category("c", "@cat")],
        tags: [{ id: "t", name: "+tag" }],
      }),
    );
    expect([out[1]?.[2], out[1]?.[3], out[1]?.[7]]).toEqual(["'@cat", "", "'+tag"]);
  });

  it("round trips quotes, commas, line breaks and non-ASCII text", () => {
    const text = 'Café "Ünï", 東京\r\nsecond\nthird 🍜';
    const [row] = body([tx("1", { merchant: text, notes: text })]) as [string[]];
    expect([row[1], row[5]]).toEqual([text, text]);
  });
});
