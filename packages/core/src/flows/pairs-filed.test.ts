import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { spentInRange } from "../budget/spend.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { findTransferPairs } from "./pairs.ts";

const categories = [
  category({ id: "travel" }),
  category({ id: "pay", kind: "income" }),
  category({ id: "moves", kind: "transfer" }),
];
const accounts = [account({ id: "card", type: "credit" }), account({ id: "save" })];

const flight = (over: Partial<Transaction> = {}) =>
  tx({ id: "flight", accountId: "card", date: "2026-12-02", amountCents: -50000, ...over });
const move = (over: Partial<Transaction> = {}) =>
  tx({
    id: "move",
    accountId: "save",
    date: "2026-12-04",
    amountCents: 50000,
    categoryId: "moves",
    ...over,
  });

const home = (transactions: Transaction[], over: Partial<Snapshot> = {}) =>
  withSnapshot({ categories, accounts, transactions, ...over });
const paired = (s: Snapshot) => findTransferPairs(s).length;
const spent = (s: Snapshot) => spentInRange(s, "2026-12-01", "2026-12-31");

const rule = (actions: Snapshot["rules"][number]["actions"], merchant: string) => ({
  id: "r",
  criteria: { merchant: { op: "contains" as const, value: merchant } },
  actions,
});

describe("a row given a spending or income category", () => {
  it("is not paired when the owner chose it", () => {
    const s = home([flight({ categoryId: "travel", categoryFromUser: true }), move()]);
    expect(paired(s)).toBe(0);
    expect(spent(s)).toBe(50000);
  });

  it("is not paired when a rule chose it", () => {
    const rules = [rule({ setCategoryId: "travel" }, "Air")];
    const s = home([flight({ categoryId: "travel", merchant: "Example Air" }), move()], { rules });
    expect(paired(s)).toBe(0);
  });

  it("is not paired as income, chosen by the owner or a payback rule", () => {
    const out = flight({ categoryId: "moves" });
    const mine = move({ categoryId: "pay", categoryFromUser: true });
    expect(paired(home([out, mine]))).toBe(0);
    const rules = [rule({ paybackCategoryId: "pay" }, "Refund Co")];
    const ruled = move({ categoryId: "pay", merchant: "Refund Co" });
    expect(paired(home([out, ruled], { rules }))).toBe(0);
  });

  it("is not paired when one of its split lines is spending the owner chose", () => {
    const splits = [
      { categoryId: "travel", amountCents: -20000 },
      { categoryId: "moves", amountCents: -30000 },
    ];
    expect(paired(home([flight({ categoryId: "moves", splits }), move()]))).toBe(0);
  });

  it("still pairs when only the bank's default filed it", () => {
    expect(paired(home([flight({ categoryId: "travel" }), move()]))).toBe(1);
  });

  it("still pairs when the owner filed it as a transfer", () => {
    expect(paired(home([flight({ categoryId: "moves", categoryFromUser: true }), move()]))).toBe(1);
  });

  it("stays paired when the owner confirmed the pair", () => {
    const transferPairs = [{ id: "p", outId: "flight", inId: "move", confirmed: true }];
    const s = home([flight({ categoryId: "travel", categoryFromUser: true }), move()], {
      transferPairs,
    });
    expect(paired(s)).toBe(1);
    expect(spent(s)).toBe(0);
  });

  it("drops the pair as soon as a rule is added", () => {
    const s = home([flight({ categoryId: "travel", merchant: "Example Air" }), move()]);
    expect(paired(s)).toBe(1);
    expect(paired({ ...s, rules: [rule({ setCategoryId: "travel" }, "Air")] })).toBe(0);
  });
});

describe("a snapshot with no rules list", () => {
  it("still pairs, so one bad field cannot take down every screen that counts", () => {
    const s = home([flight({ categoryId: "travel" }), move()], { rules: null as never });
    expect(paired(s)).toBe(1);
  });
});

describe("any automatic pair", () => {
  const filedArb = fc.record({
    cents: fc.constantFrom(5000, 50000),
    day: fc.integer({ min: 1, max: 9 }),
    out: fc.boolean(),
    categoryId: fc.constantFrom("travel", "pay", "moves", null),
    categoryFromUser: fc.boolean(),
  });

  it("never holds a row the owner filed as spending or income", () => {
    fc.assert(
      fc.property(fc.array(filedArb, { maxLength: 8 }), (drawn) => {
        const rows = drawn.map((d, i) =>
          tx({
            id: `t${i}`,
            accountId: d.out ? "card" : "save",
            date: `2026-12-0${d.day}`,
            amountCents: d.out ? -d.cents : d.cents,
            categoryId: d.categoryId,
            categoryFromUser: d.categoryFromUser,
            providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
          }),
        );
        const filed = new Set(
          rows
            .filter((t) => t.categoryFromUser && ["travel", "pay"].includes(t.categoryId ?? ""))
            .map((t) => t.id),
        );
        for (const p of findTransferPairs(home(rows)))
          expect([p.outId, p.inId].filter((id) => filed.has(id))).toEqual([]);
      }),
      { seed: 20261221, numRuns: 300 },
    );
  });
});
