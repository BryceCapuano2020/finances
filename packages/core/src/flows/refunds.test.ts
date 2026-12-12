import { describe, expect, it } from "vitest";
import { category, emptySnapshot, tx, withSnapshot } from "../insights/testkit.ts";
import { bigRefunds } from "./refunds.ts";

const categories = [
  category({ id: "shop" }),
  category({ id: "pay", kind: "income" }),
  category({ id: "xfer", kind: "transfer" }),
];

const snap = (transactions: ReturnType<typeof tx>[]) => withSnapshot({ categories, transactions });
const spend = tx({ id: "s", date: "2026-12-02", amountCents: -20000, categoryId: "shop" });
const refund = (over = {}) =>
  tx({ id: "r", date: "2026-12-10", amountCents: 30000, categoryId: "shop", ...over });

describe("bigRefunds", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(bigRefunds(emptySnapshot(), "2026-12")).toEqual([]);
  });

  it("returns an inflow larger than the category's outflows that month", () => {
    expect(bigRefunds(snap([spend, refund()]), "2026-12")).toEqual(["r"]);
  });

  it("ignores a refund no larger than the outflows", () => {
    expect(bigRefunds(snap([spend, refund({ amountCents: 20000 })]), "2026-12")).toEqual([]);
  });

  it("flags a refund with no outflows at all", () => {
    expect(bigRefunds(snap([refund()]), "2026-12")).toEqual(["r"]);
  });

  it("looks at one month and one category at a time", () => {
    expect(bigRefunds(snap([spend, refund()]), "2026-11")).toEqual([]);
    const other = tx({ id: "o", date: "2026-12-03", amountCents: -90000, categoryId: "pay" });
    expect(bigRefunds(snap([other, refund()]), "2026-12")).toEqual(["r"]);
  });

  it("only considers expense categories and settled rows", () => {
    expect(bigRefunds(snap([refund({ categoryId: "pay" })]), "2026-12")).toEqual([]);
    expect(bigRefunds(snap([refund({ categoryId: "xfer" })]), "2026-12")).toEqual([]);
    expect(bigRefunds(snap([refund({ categoryId: null })]), "2026-12")).toEqual([]);
    expect(bigRefunds(snap([refund({ pending: true })]), "2026-12")).toEqual([]);
  });

  it("skips refunds the owner already decided", () => {
    expect(bigRefunds(snap([refund({ countAsSpending: true })]), "2026-12")).toEqual([]);
    expect(bigRefunds(snap([refund({ countAsSpending: false })]), "2026-12")).toEqual([]);
  });
});
