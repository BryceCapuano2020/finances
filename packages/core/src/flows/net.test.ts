import { describe, expect, it } from "vitest";
import { account, category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import { cashFlow } from "./cash-flow.ts";
import { netTransactions } from "./net.ts";

const accounts = [
  account({ id: "chk" }),
  account({ id: "card", type: "credit" }),
  account({ id: "venmo", institution: "Venmo" }),
];
const categories = [category({ id: "food" }), category({ id: "xfer", kind: "transfer" })];

const ids = (list: ReturnType<typeof tx>[]) => list.map((t) => t.id);

describe("netTransactions", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(netTransactions(emptySnapshot())).toEqual([]);
  });

  it("drops transfer-kind categories", () => {
    const transactions = [tx({ id: "a", categoryId: "xfer" }), tx({ id: "b", categoryId: "food" })];
    expect(ids(netTransactions(withSnapshot({ categories, transactions })))).toEqual(["b"]);
  });

  it("counts a split row as its lines and drops a transfer line", () => {
    const split = tx({
      id: "s",
      categoryId: "food",
      amountCents: -10_000,
      splits: [
        { categoryId: "food", amountCents: -7_000 },
        { categoryId: "xfer", amountCents: -3_000 },
      ],
    });
    const rows = netTransactions(withSnapshot({ categories, transactions: [split] }));
    expect(rows.map((t) => [t.id, t.splitOf, t.categoryId, t.amountCents])).toEqual([
      ["s#0", "s", "food", -7_000],
    ]);
  });

  it("keeps a split row whose parent category is a transfer", () => {
    const split = tx({
      id: "s",
      categoryId: "xfer",
      amountCents: -10_000,
      splits: [
        { categoryId: "food", amountCents: -4_000 },
        { categoryId: "xfer", amountCents: -6_000 },
      ],
    });
    expect(ids(netTransactions(withSnapshot({ categories, transactions: [split] })))).toEqual([
      "s#0",
    ]);
  });

  it("drops both legs of a confirmed pair", () => {
    const transactions = [
      tx({ id: "o", accountId: "chk", amountCents: -9000, date: "2026-12-01" }),
      tx({ id: "i", accountId: "card", amountCents: 9000, date: "2026-12-20" }),
      tx({ id: "k", accountId: "chk", amountCents: -100 }),
    ];
    const transferPairs = [{ id: "p", outId: "o", inId: "i", confirmed: true }];
    expect(ids(netTransactions(withSnapshot({ accounts, transactions, transferPairs })))).toEqual([
      "k",
    ]);
  });

  it("drops auto pairs within 3 days and keeps those at 4 or 5", () => {
    const legs = (gap: number) => [
      tx({
        id: "o",
        accountId: "chk",
        amountCents: -9000,
        date: "2026-12-01",
        providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
      }),
      tx({ id: "i", accountId: "card", amountCents: 9000, date: `2026-12-0${1 + gap}` }),
    ];
    expect(netTransactions(withSnapshot({ accounts, transactions: legs(3) }))).toEqual([]);
    expect(ids(netTransactions(withSnapshot({ accounts, transactions: legs(4) })))).toEqual([
      "o",
      "i",
    ]);
  });

  it("keeps pending rows", () => {
    const transactions = [tx({ id: "p", pending: true, categoryId: "food" })];
    expect(ids(netTransactions(withSnapshot({ categories, transactions })))).toEqual(["p"]);
  });

  it("folds confirmed paybacks into the charge", () => {
    const transactions = [
      tx({ id: "c", accountId: "chk", amountCents: -10000, categoryId: "food" }),
      tx({ id: "p1", accountId: "venmo", amountCents: 2500 }),
      tx({ id: "p2", accountId: "venmo", amountCents: 2500 }),
    ];
    const paybackLinks = [
      { id: "l1", chargeId: "c", paybackId: "p1", confirmed: true },
      { id: "l2", chargeId: "c", paybackId: "p2", confirmed: true },
    ];
    const result = netTransactions(
      withSnapshot({ accounts, categories, transactions, paybackLinks }),
    );
    expect(result.map((t) => [t.id, t.amountCents])).toEqual([["c", -5000]]);
  });

  it("never lets a payback push a charge above zero", () => {
    const transactions = [
      tx({ id: "c", accountId: "chk", amountCents: -614, categoryId: "food" }),
      tx({ id: "p", accountId: "venmo", amountCents: 3000 }),
    ];
    const paybackLinks = [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }];
    const result = netTransactions(
      withSnapshot({ accounts, categories, transactions, paybackLinks }),
    );
    expect(result.map((t) => [t.id, t.amountCents])).toEqual([["c", 0]]);
  });

  it("folds a payback into a split charge from the last line back", () => {
    const transactions = [
      tx({
        id: "c",
        accountId: "chk",
        amountCents: -51,
        categoryId: "food",
        splits: [
          { categoryId: "food", amountCents: -1 },
          { categoryId: null, amountCents: -50 },
        ],
      }),
      tx({ id: "p", accountId: "venmo", amountCents: 50 }),
    ];
    const paybackLinks = [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }];
    const result = netTransactions(
      withSnapshot({ accounts, categories, transactions, paybackLinks }),
    );
    expect(result.map((t) => [t.id, t.amountCents])).toEqual([
      ["c#0", -1],
      ["c#1", 0],
    ]);
  });

  it("shares one payback across the charges it is linked to", () => {
    const transactions = [
      tx({ id: "c1", accountId: "chk", amountCents: -1, categoryId: "food" }),
      tx({ id: "p", accountId: "venmo", amountCents: 1 }),
      tx({ id: "c2", accountId: "chk", amountCents: -1, categoryId: "food" }),
    ];
    const paybackLinks = [
      { id: "l1", chargeId: "c1", paybackId: "p", confirmed: true },
      { id: "l2", chargeId: "c2", paybackId: "p", confirmed: true },
    ];
    const result = netTransactions(
      withSnapshot({ accounts, categories, transactions, paybackLinks }),
    );
    expect(result.map((t) => [t.id, t.amountCents])).toEqual([
      ["c1", 0],
      ["c2", -1],
    ]);
  });

  it("ignores unconfirmed paybacks", () => {
    const transactions = [
      tx({ id: "c", accountId: "chk", amountCents: -10000, categoryId: "food" }),
      tx({ id: "p", accountId: "venmo", amountCents: 2500 }),
    ];
    const paybackLinks = [{ id: "l", chargeId: "c", paybackId: "p", confirmed: false }];
    const result = netTransactions(
      withSnapshot({ accounts, categories, transactions, paybackLinks }),
    );
    expect(result.map((t) => t.amountCents)).toEqual([-10000, 2500]);
  });

  it("does not change the input", () => {
    const transactions = [tx({ id: "c", amountCents: -10000 }), tx({ id: "p", amountCents: 2500 })];
    const paybackLinks = [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }];
    netTransactions(withSnapshot({ transactions, paybackLinks }));
    expect(transactions[0]?.amountCents).toBe(-10000);
  });

  it("drops transactions marked not to count as spending", () => {
    const transactions = [
      tx({ id: "no", countAsSpending: false }),
      tx({ id: "yes", countAsSpending: true }),
      tx({ id: "plain" }),
    ];
    expect(ids(netTransactions(withSnapshot({ transactions })))).toEqual(["yes", "plain"]);
  });

  it("leaves a transfer-kind Security deposit out of net cash flow", () => {
    const snapshot = withSnapshot({
      categories: [
        category({ id: "deposit", name: "Security deposit", kind: "transfer" }),
        category({ id: "food" }),
      ],
      transactions: [
        tx({ id: "d", categoryId: "deposit", amountCents: -250000 }),
        tx({ id: "f", categoryId: "food", amountCents: -4000 }),
      ],
    });
    expect(ids(netTransactions(snapshot))).toEqual(["f"]);
    expect(cashFlow(snapshot, "2026-12-01", "2026-12-31").expenseCents).toBe(4000);
  });
});
