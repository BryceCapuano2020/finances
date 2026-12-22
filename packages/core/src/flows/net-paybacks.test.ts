import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { spentInRange } from "../budget/spend.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { netTransactions } from "./net.ts";

const categories = [category({ id: "dining" }), category({ id: "xfer", kind: "transfer" })];
const accounts = [account({ id: "a1" }), account({ id: "a2" })];

const dinner = tx({ id: "dinner", date: "2026-12-05", amountCents: -20000, categoryId: "dining" });
const back = (over: Partial<Transaction> = {}) =>
  tx({ id: "back", date: "2026-12-07", amountCents: 15000, categoryId: "xfer", ...over });
const link = { id: "l", chargeId: "dinner", paybackId: "back", confirmed: true };

const home = (transactions: Transaction[], over: Partial<Snapshot> = {}) =>
  withSnapshot({ categories, accounts, transactions, paybackLinks: [link], ...over });
const spent = (s: Snapshot) => spentInRange(s, "2026-12-01", "2026-12-31");
const rows = (s: Snapshot) => netTransactions(s).map((t) => [t.id, t.amountCents]);

describe("a linked payback filed as a transfer", () => {
  it("nets its charge once", () => {
    const s = home([dinner, back()]);
    expect(rows(s)).toEqual([["dinner", -5000]]);
    expect(spent(s)).toBe(5000);
  });

  it("nets when the payback is split with a transfer line", () => {
    const splits = [
      { categoryId: "xfer", amountCents: 10000 },
      { categoryId: "dining", amountCents: 5000 },
    ];
    expect(spent(home([dinner, back({ categoryId: "dining", splits })]))).toBe(5000);
  });

  it("nets even when an outflow of the same amount could pair with it", () => {
    const move = tx({
      id: "move",
      accountId: "a2",
      date: "2026-12-07",
      amountCents: -15000,
      providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
      categoryId: "xfer",
    });
    expect(spent(home([dinner, back(), move]))).toBe(5000);
  });

  it("stays out when its charge does not count", () => {
    const s = home([{ ...dinner, countAsSpending: false }, back()]);
    expect(rows(s)).toEqual([]);
  });

  it("stays out while the link is only suggested", () => {
    const s = home([dinner, back()], { paybackLinks: [{ ...link, confirmed: false }] });
    expect(rows(s)).toEqual([["dinner", -20000]]);
  });

  it("stays with a transfer the owner confirmed", () => {
    const move = tx({ id: "move", accountId: "a2", date: "2026-12-07", amountCents: -15000 });
    const transferPairs = [{ id: "p", outId: "move", inId: "back", confirmed: true }];
    expect(spent(home([dinner, back(), move], { transferPairs }))).toBe(20000);
  });
});

describe("any linked payback", () => {
  const refiled = (s: Snapshot, categoryId: string): Snapshot => {
    const paid = new Set((s.paybackLinks ?? []).map((l) => l.paybackId));
    return {
      ...s,
      transactions: s.transactions.map((t) => {
        if (!paid.has(t.id)) return t;
        const { splits: _, ...whole } = t;
        return { ...whole, categoryId };
      }),
    };
  };

  it("leaves the same net rows whether it is filed as a transfer or as spending", () => {
    holds(snapshotArb, ({ snapshot }) => {
      const charges = new Set((snapshot.paybackLinks ?? []).map((l) => l.chargeId));
      fc.pre((snapshot.paybackLinks ?? []).every((l) => l.confirmed && !charges.has(l.paybackId)));
      const chargeRows = (s: Snapshot) =>
        netTransactions(s).filter((t) => charges.has(t.splitOf ?? t.id));
      expect(chargeRows(refiled(snapshot, "moves"))).toEqual(chargeRows(refiled(snapshot, "food")));
    });
  });
});
