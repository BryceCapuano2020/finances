import { describe, expect, it } from "vitest";
import { idleCash } from "./idle-cash.ts";
import { account, category, emptySnapshot, tx, withSnapshot } from "./testkit.ts";

const spending = (cents: number) => [
  tx({ id: "s1", date: "2026-10-15", amountCents: -cents, categoryId: "food" }),
  tx({ id: "s2", date: "2026-11-20", amountCents: -cents, categoryId: "food" }),
  tx({ id: "s3", date: "2026-12-10", amountCents: -cents, categoryId: "food" }),
];

const snapshotWith = (balance: number, outflow: number) =>
  withSnapshot({
    accounts: [account({ id: "chk", balanceCents: balance })],
    categories: [category({ id: "food" })],
    transactions: spending(outflow),
  });

describe("idleCash", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(idleCash(emptySnapshot())).toEqual([]);
  });

  it("flags cash above twice the average monthly outflow", () => {
    const [insight] = idleCash(snapshotWith(3000000, 300000));
    expect(insight?.key).toBe("cash_savings:idle_cash:2026-12");
    expect(insight?.kind).toBe("cash_savings");
    expect(insight?.title).toContain("$24,000");
    expect(insight?.subjectIds).toEqual(["chk"]);
    expect(insight?.figures).toEqual([
      { label: "Cash", cents: 3000000 },
      { label: "Buffer", cents: 600000 },
      { label: "Idle", cents: 2400000 },
      { label: "Missed per month", cents: 8000 },
    ]);
  });

  it("does not flag cash exactly at the buffer", () => {
    expect(idleCash(snapshotWith(600000, 300000))).toEqual([]);
  });

  it("flags cash one cent above the buffer", () => {
    expect(idleCash(snapshotWith(600001, 300000))).toHaveLength(1);
  });

  it("ranks by missed yield", () => {
    expect(idleCash(snapshotWith(5000000, 300000))[0]?.severity).toBe("act");
    expect(idleCash(snapshotWith(900000, 300000))[0]?.severity).toBe("warn");
    expect(idleCash(snapshotWith(700000, 300000))[0]?.severity).toBe("info");
  });

  it("ignores transactions older than 90 days", () => {
    const snapshot = snapshotWith(700000, 300000);
    snapshot.transactions.push(tx({ id: "old", date: "2026-09-15", amountCents: -9000000 }));
    expect(idleCash(snapshot)).toHaveLength(1);
  });

  it("ignores transfers and inflows when measuring outflow", () => {
    const snapshot = snapshotWith(700000, 300000);
    snapshot.categories.push(category({ id: "xfer", kind: "transfer" }));
    snapshot.transactions.push(
      tx({ id: "t1", date: "2026-12-01", amountCents: -9000000, categoryId: "xfer" }),
      tx({ id: "t2", date: "2026-12-02", amountCents: 9000000 }),
    );
    expect(idleCash(snapshot)).toHaveLength(1);
  });

  it("only counts cash accounts", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.accounts = [account({ id: "inv", type: "investment", balanceCents: 3000000 })];
    expect(idleCash(snapshot)).toEqual([]);
  });

  it("emits nothing when there are no transactions", () => {
    const snapshot = withSnapshot({ accounts: [account({ id: "chk", balanceCents: 9000000 })] });
    expect(idleCash(snapshot)).toEqual([]);
  });

  it("emits nothing with fewer than 60 days of history", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.transactions = snapshot.transactions.map((t) => ({ ...t, date: "2026-10-17" }));
    expect(idleCash(snapshot)).toEqual([]);
  });

  it("emits with exactly 60 days of history", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.transactions[0] = { ...tx({ id: "s1", amountCents: -300000 }), date: "2026-10-16" };
    expect(idleCash(snapshot)).toHaveLength(1);
  });

  it("emits nothing when the window has no expense outflow", () => {
    const snapshot = withSnapshot({
      accounts: [account({ id: "chk", balanceCents: 9000000 })],
      transactions: [
        tx({ id: "old", date: "2026-06-01", amountCents: -1000 }),
        tx({ id: "in", date: "2026-12-01", amountCents: 500000 }),
      ],
    });
    expect(idleCash(snapshot)).toEqual([]);
  });

  it("counts card spending toward the buffer", () => {
    const snapshot = snapshotWith(3000000, 0);
    snapshot.accounts.push(account({ id: "card", type: "credit", balanceCents: -100000 }));
    snapshot.transactions = spending(300000).map((t) => ({ ...t, accountId: "card" }));
    expect(idleCash(snapshot)[0]?.figures[1]).toEqual({ label: "Buffer", cents: 600000 });
  });

  it("nets refunds in expense categories against spending", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.transactions.push(
      tx({ id: "ref", date: "2026-12-01", amountCents: 150000, categoryId: "food" }),
    );
    expect(idleCash(snapshot)[0]?.figures[1]).toEqual({ label: "Buffer", cents: 500000 });
  });

  it("does not count uncategorized outflows as spending", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.transactions.push(tx({ id: "u", date: "2026-12-01", amountCents: -9000000 }));
    expect(idleCash(snapshot)[0]?.figures[1]).toEqual({ label: "Buffer", cents: 600000 });
  });

  it("does not count income or transfer categories as spending", () => {
    const snapshot = snapshotWith(3000000, 300000);
    snapshot.categories.push(category({ id: "pay", kind: "income" }));
    snapshot.transactions.push(
      tx({ id: "p", date: "2026-12-01", amountCents: -9000000, categoryId: "pay" }),
    );
    expect(idleCash(snapshot)[0]?.figures[1]).toEqual({ label: "Buffer", cents: 600000 });
  });
});
