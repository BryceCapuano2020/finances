import { describe, expect, it } from "vitest";
import { paydayMonths } from "./budget-paydays.ts";
import { category, emptySnapshot, tx, withSnapshot } from "./testkit.ts";

const pay = (date: string, id: string, merchant = "Acme Payroll") =>
  tx({ id, date, amountCents: 250000, merchant, categoryId: "pay" });

const payChecks = (dates: string[]) => dates.map((date, i) => pay(date, `p${i}`));

const snapshotWith = (dates: string[]) =>
  withSnapshot({
    categories: [category({ id: "pay", kind: "income" })],
    transactions: payChecks(dates),
  });

describe("paydayMonths", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(paydayMonths(emptySnapshot())).toEqual([]);
  });

  it("flags the current month when it has three paydays", () => {
    const snapshot = snapshotWith(["2026-11-03", "2026-11-17", "2026-12-01", "2026-12-15"]);
    const [insight] = paydayMonths(snapshot);
    expect(insight?.key).toBe("budget_drift:paydays:2026-12");
    expect(insight?.severity).toBe("info");
    expect(insight?.label).toBe("Paydays in December 2026");
    expect(insight?.title).toContain("3");
    expect(insight?.title).toContain("December 2026");
    expect(insight?.figures).toEqual([
      { label: "Paydays", value: "3" },
      { label: "Paycheck", cents: 250000 },
    ]);
    expect(insight?.subjectIds).toEqual(["pay"]);
  });

  it("looks one month ahead", () => {
    const snapshot = snapshotWith(["2026-11-07", "2026-11-21", "2026-12-05", "2026-12-19"]);
    const keys = paydayMonths(snapshot).map((i) => i.key);
    expect(keys).toEqual(["budget_drift:paydays:2027-01"]);
  });

  it("does not flag months with two paydays", () => {
    const snapshot = snapshotWith(["2026-10-02", "2026-10-16", "2026-10-30", "2026-11-13"]);
    snapshot.transactions.push(pay("2026-11-27", "x1"), pay("2026-12-11", "x2"));
    expect(paydayMonths(snapshot)).toEqual([]);
  });

  it("ignores irregular income", () => {
    const snapshot = snapshotWith(["2026-10-02", "2026-10-20", "2026-11-13", "2026-12-04"]);
    expect(paydayMonths(snapshot)).toEqual([]);
  });

  it("needs at least four paychecks to call it biweekly", () => {
    const snapshot = snapshotWith(["2026-11-13", "2026-11-27", "2026-12-11"]);
    snapshot.transactions = snapshot.transactions.slice(0, 3);
    expect(paydayMonths(snapshot)).toEqual([]);
  });

  it("ignores payments outside income categories", () => {
    const snapshot = snapshotWith(["2026-10-30", "2026-11-13", "2026-11-27", "2026-12-11"]);
    snapshot.categories = [category({ id: "pay", kind: "expense" })];
    expect(paydayMonths(snapshot)).toEqual([]);
  });
});
