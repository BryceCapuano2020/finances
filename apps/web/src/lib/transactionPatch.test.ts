import { describe, expect, it } from "vitest";
import { asMerchant, type Snapshot, sourceKey, type Transaction } from "./merchant.ts";
import {
  applyTxPatch,
  renameRows,
  sameMerchantIds,
  setStreamRejected,
  withChargeStream,
  withLines,
} from "./transactionPatch.ts";

const tx = (id: string, merchant: string): Transaction =>
  ({ id, merchant: asMerchant(merchant), categoryId: null }) as unknown as Transaction;

const snapshot = {
  transactions: [tx("t1", "SQ CAFE"), tx("t2", "SQ CAFE"), tx("t3", "Gym")],
  recurring: [{ id: "s1" }, { id: "s2" }],
} as unknown as Snapshot;

describe("transaction patches", () => {
  it("sets merchant, date and the spending flag on one row", () => {
    const next = applyTxPatch(snapshot, "t1", {
      merchant: "Cafe",
      date: "2030-01-02",
      countAsSpending: false,
    });
    expect(next.transactions[0]).toMatchObject({
      merchant: "Cafe",
      date: "2030-01-02",
      countAsSpending: false,
    });
    expect(next.transactions[1]).toBe(snapshot.transactions[1]);
  });

  it("finds and renames every other row from the same merchant", () => {
    expect(sameMerchantIds(snapshot.transactions, "SQ CAFE", "t1")).toEqual(["t2"]);
    expect(renameRows(snapshot, ["t2"], "Cafe").transactions.map((t) => t.merchant)).toEqual([
      "SQ CAFE",
      "Cafe",
      "Gym",
    ]);
  });

  it("marks one stream rejected or back on", () => {
    const off = setStreamRejected(snapshot, "s1", true);
    expect(off.recurring).toEqual([{ id: "s1", rejected: true }, { id: "s2" }]);
    expect(setStreamRejected(off, "s1", false).recurring).toEqual([{ id: "s1" }, { id: "s2" }]);
  });
});

describe("renames keep the source merchant", () => {
  it("remembers the bank name once, and forgets it when renamed back", () => {
    const once = applyTxPatch(snapshot, "t1", { merchant: "Cafe" });
    const twice = applyTxPatch(once, "t1", { merchant: "Corner" });
    expect(twice.transactions[0]).toMatchObject({ merchant: "Corner", sourceMerchant: "SQ CAFE" });
    expect(sourceKey(twice.transactions[0] as Transaction)).toBe("SQ CAFE");
    const back = applyTxPatch(twice, "t1", { merchant: "SQ CAFE" });
    expect(back.transactions[0]).not.toHaveProperty("sourceMerchant");
    expect(renameRows(snapshot, ["t2"], "Cafe").transactions[1]).toMatchObject({
      sourceMerchant: "SQ CAFE",
    });
  });
});

describe("split and amount edits", () => {
  const lines = [
    { categoryId: "food", amountCents: -60 },
    { categoryId: null, amountCents: -40 },
  ];

  it("set lines and an amount, then clear the lines", () => {
    const row = snapshot.transactions[0] as Transaction;
    const split = withLines(row, { lines, amountCents: -100 });
    expect(split).toMatchObject({ splits: lines, amountCents: -100 });
    expect(withLines(split, { lines: [] })).not.toHaveProperty("splits");
    expect(withLines(split, { amountCents: -50 }).splits?.map((l) => l.amountCents)).toEqual([
      -30, -20,
    ]);
  });

  it("drops the split and unreviews the row when the amount flips sign", () => {
    const row = { ...(snapshot.transactions[0] as Transaction), amountCents: -100, reviewed: true };
    const flipped = withLines({ ...row, splits: lines }, { amountCents: 100 });
    expect(flipped).not.toHaveProperty("splits");
    expect(flipped.reviewed).toBe(false);
  });
});

describe("add bill from a charge", () => {
  const charge = {
    id: "c1",
    merchant: asMerchant("Fiber Co"),
    categoryId: "net",
    accountId: "a1",
    amountCents: -5550,
    date: "2030-03-10",
    pending: false,
  } as unknown as Transaction;

  it("adds the charge's monthly stream", () => {
    const next = withChargeStream(snapshot, charge, "2030-03-20");
    expect(next.recurring.at(-1)).toMatchObject({
      id: "fiber co|net",
      cadence: "monthly",
      amountCents: -5550,
      nextDate: "2030-04-10",
    });
  });

  it("revives a dismissed stream instead of adding a second", () => {
    const dismissed = {
      ...snapshot,
      recurring: [{ id: "fiber co|net", rejected: true }],
    } as unknown as Snapshot;
    expect(withChargeStream(dismissed, charge, "2030-03-20").recurring).toEqual([
      { id: "fiber co|net" },
    ]);
  });
});
