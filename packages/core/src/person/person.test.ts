import { describe, expect, test } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { personFigures, personKey, personOf, personRows, personSummary } from "./index.ts";

const base = demoSnapshot();
const TODAY = "2031-12-11";
const {
  countAsSpending: _,
  logoUrl: __,
  providerCategory: ___,
  ...template
} = base.transactions[0] as Transaction;
const tx = (id: string, over: Partial<Transaction> = {}): Transaction => ({
  ...template,
  id,
  accountId: "checking",
  date: TODAY,
  amountCents: 1000,
  merchant: "Venmo",
  rawDescription: "VENMO PAYMENT JANE SAMPLE",
  notes: "",
  categoryId: null,
  pending: false,
  ...over,
});
const snapshot = (transactions: Transaction[]): Snapshot => ({
  ...base,
  accounts: [
    ...base.accounts,
    { ...(base.accounts[0] as Snapshot["accounts"][number]), id: "vm", institution: "Venmo" },
  ],
  transactions,
  transferPairs: [],
  paybackLinks: [],
  rules: [],
});
const plain = (over: Partial<Transaction>) =>
  tx("x", { merchant: "Jane Sample", rawDescription: "Jane Sample", ...over });

describe("personOf", () => {
  test.each([
    ["a bank line from an app, money in", tx("a"), "", "Jane Sample"],
    ["a bank line from an app, money out", tx("a", { amountCents: -1000 }), "", "Jane Sample"],
    [
      "extra spaces",
      tx("a", { rawDescription: "VENMO  PAYMENT  JANE   SAMPLE" }),
      "",
      "Jane Sample",
    ],
    ["Zelle", tx("a", { rawDescription: "Zelle payment from JANE SAMPLE" }), "", "Jane Sample"],
    ["a row of the app itself", plain({ merchant: 'Jane Sample "rent"' }), "Venmo", "Jane Sample"],
    ["money sent", tx("a", { rawDescription: "Zelle payment to Jane Sample" }), "", "Jane Sample"],
    [
      "a reference code",
      tx("a", { rawDescription: "Zelle payment to Jane Sample JPM99abc1" }),
      "",
      "Jane Sample",
    ],
    ["a starred line", tx("a", { rawDescription: "CASH APP*JANE SAMPLE" }), "", "Jane Sample"],
    ["a first name only", tx("a", { rawDescription: "Zelle money sent to Jane" }), "", "Jane"],
  ])("reads %s", (_, row, institution, name) => {
    expect(personOf(row, institution)).toBe(name);
  });

  test.each([
    ["a shop", plain({}), ""],
    [
      "a company sending a bank transfer",
      plain({ providerCategory: "TRANSFER_IN_OTHER_TRANSFER_IN" }),
      "",
    ],
    ["the app's card payment", tx("a", { rawDescription: "VENMO CREDIT CARD PAYMENT" }), ""],
    ["the app's deposit", tx("a", { rawDescription: "VENMO DIRECT DEPOSIT" }), ""],
    ["interest inside the app", plain({ merchant: "Interest" }), "Venmo"],
    [
      "a move between own accounts",
      plain({ providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" }),
      "",
    ],
    ["a deposit", plain({ providerCategory: "TRANSFER_IN_DEPOSIT" }), ""],
    ["an app cash out", tx("a", { rawDescription: "VENMO CASHOUT" }), ""],
    [
      "a cash out inside the app",
      plain({ merchant: "Standard Transfer", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" }),
      "Venmo",
    ],
    ["a shop paid from the app", plain({ providerCategory: "FOOD_AND_DRINK_RESTAURANT" }), "Venmo"],
  ])("leaves out %s", (_, row, institution) => {
    expect(personOf(row, institution)).toBeNull();
  });

  test("one person however the bank writes the name", () => {
    expect(personKey("  JANE   sample ")).toBe(personKey("Jane Sample"));
  });
});

describe("personRows", () => {
  test("an excluded waiting copy is hidden here as in every other list", () => {
    const rows = [tx("waiting", { pending: true, countAsSpending: false }), tx("posted", {})];
    expect(personRows(snapshot(rows), "Jane Sample").map((t) => t.id)).toEqual(["posted"]);
  });

  test("every row with the person, newest first, a pending copy counted once", () => {
    const rows = personRows(
      snapshot([
        tx("old", { date: "2031-10-01" }),
        tx("out", { amountCents: -500 }),
        tx("held", { date: "2031-12-04", amountCents: 700, pending: true }),
        tx("posted", { date: "2031-12-05", amountCents: 700 }),
        tx("other", { rawDescription: "VENMO PAYMENT JOHN SAMPLE" }),
      ]),
      "jane sample",
    );
    expect(rows.map((t) => t.id)).toEqual(["out", "posted", "old"]);
  });
});

describe("personSummary", () => {
  const rows = [
    tx("a", { date: "2031-10-17", amountCents: 3000 }),
    tx("b", { date: "2031-10-17", amountCents: 3000 }),
    tx("c", { date: "2031-12-04", amountCents: -2500, categoryId: "restaurants" }),
    tx("pending", { date: "2031-12-10", amountCents: -100, pending: true }),
    tx("excluded", { amountCents: 99_900, countAsSpending: false }),
    tx("too-old", { date: "2030-12-29", amountCents: 50_000 }),
    tx("transfer", { date: "2031-11-09", amountCents: 1000, categoryId: "transfer" }),
  ];

  test("what came in and what went out in 12 months, filed or not", () => {
    const s = personSummary(snapshot(rows), "Jane Sample", TODAY);
    expect(s).toMatchObject({ inCents: 7000, outCents: 2600, netCents: -4400, leading: "in" });
    expect(s.months).toHaveLength(12);
    expect(s.months.at(-1)).toEqual({ month: "2031-12", inCents: 0, outCents: 2600 });
    expect(s.months.at(-3)).toEqual({ month: "2031-10", inCents: 6000, outCents: 0 });
  });

  test("averages each direction over complete months since its first row", () => {
    const recent = [
      ...rows.filter((t) => t.id !== "too-old"),
      tx("sep", { date: "2031-09-03", amountCents: 500 }),
    ];
    const s = personSummary(snapshot(recent), "Jane Sample", TODAY);
    expect(s.averageInCents).toBe(2500);
    expect(s.averageOutCents).toBe(0);
  });

  test("a payback linked to a charge still came in", () => {
    const linked = {
      ...snapshot([tx("charge", { rawDescription: "SHOP", amountCents: -9000 }), tx("p")]),
      paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "p", confirmed: true }],
    };
    expect(personSummary(linked, "Jane Sample", TODAY).inCents).toBe(1000);
  });

  test("a first row before the 12 months averages over all of them", () => {
    const s = personSummary(
      snapshot([
        tx("old", { date: "2029-01-03" }),
        tx("new", { date: "2031-11-07", amountCents: 1100 }),
      ]),
      "Jane Sample",
      TODAY,
    );
    expect(s.averageInCents).toBe(100);
  });

  test.each([
    ["cents hidden", true, { inCents: 2000, outCents: 1000, netCents: -1000 }],
    ["cents shown", false, { inCents: 2040, outCents: 1060, netCents: -980 }],
  ])("in less out is the net shown, with %s", (_, whole, figures) => {
    const s = personSummary(
      snapshot([tx("a", { amountCents: 2040 }), tx("b", { amountCents: -1060 })]),
      "Jane Sample",
      TODAY,
    );
    expect(personFigures(s, whole)).toEqual(figures);
  });

  test("no average until three months are complete", () => {
    const s = personSummary(
      snapshot([tx("a", { date: "2031-10-17" }), tx("b", { date: "2031-12-04" })]),
      "Jane Sample",
      TODAY,
    );
    expect([s.averageInCents, s.averageOutCents]).toEqual([null, null]);
  });

  test("names the sides money moved", () => {
    const sides = (rows: Transaction[]) =>
      personSummary(snapshot(rows), "Jane Sample", TODAY).sides;
    expect(sides([tx("a")])).toEqual(["in"]);
    expect(sides([tx("a", { amountCents: -700 })])).toEqual(["out"]);
    expect(sides([tx("a"), tx("b", { amountCents: -700 })])).toEqual(["in", "out"]);
    expect(sides([])).toEqual([]);
  });

  test("nobody", () => {
    expect(personSummary(snapshot([]), "Nobody Here", TODAY)).toMatchObject({
      inCents: 0,
      outCents: 0,
      netCents: 0,
      averageInCents: null,
      averageOutCents: null,
    });
  });
});
