import type { Category, RecurringStream, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { fixedChecklist } from "./fixedChecklist.ts";

const stream = (id: string, over: Partial<RecurringStream>): RecurringStream => ({
  id,
  merchant: id,
  cadence: "monthly",
  amountCents: 10000,
  accountId: null,
  categoryId: null,
  lastDate: null,
  nextDate: null,
  ...over,
});
const cat = (id: string, kind: Category["kind"]): Category =>
  ({
    id,
    name: id,
    group: "g",
    kind,
    variability: null,
    rollover: false,
    emoji: "",
    disabled: false,
  }) as Category;

describe("fixedChecklist", () => {
  const streams = [
    stream("Rent", {
      lastDate: "2030-12-01",
      nextDate: "2031-01-01",
      amountCents: 200000,
      categoryId: "rent",
    }),
    stream("Gym", { lastDate: "2030-11-15", nextDate: "2030-12-15", categoryId: "gym" }),
    stream("Payroll", { lastDate: "2030-12-02", nextDate: "2030-12-16", categoryId: "pay" }),
    stream("Old", { lastDate: "2030-09-01", nextDate: "2030-12-20", categoryId: "old" }),
  ];
  const cats = [
    cat("rent", "expense"),
    cat("gym", "expense"),
    cat("pay", "income"),
    cat("old", "expense"),
  ];
  const rows = fixedChecklist(streams, cats, "2030-12", "2030-12-10", { spending: [], off: [] });

  it("marks bills paid when they posted this month and due when one is coming", () => {
    expect(rows.map((r) => [r.merchant, r.status, r.date])).toEqual([
      ["Rent", "paid", "2030-12-01"],
      ["Gym", "due", "2030-12-15"],
    ]);
  });
  it("carries the category group for the icon", () => {
    expect(rows.map((r) => r.group)).toEqual(["g", "g"]);
  });
  it("leaves out income and streams with nothing this month", () => {
    expect(rows.some((r) => r.merchant === "Payroll" || r.merchant === "Old")).toBe(false);
  });

  describe("fixed categories with no stream", () => {
    const fixed = (id: string, over: Partial<Category> = {}): Category =>
      ({ ...cat(id, "expense"), variability: "fixed", name: id, ...over }) as Category;
    const charge = (id: string, categoryId: string, date: string, cents: number) =>
      ({ id, categoryId, date, amountCents: -cents }) as Transaction;
    const spending = [
      charge("a", "mortgage", "2030-12-01", 100000),
      charge("b", "mortgage", "2030-12-04", 5000),
      charge("c", "rent", "2030-12-02", 200000),
    ];
    const categories = [
      ...cats.filter((c) => c.id !== "rent"),
      fixed("mortgage"),
      fixed("rent"),
      fixed("quiet"),
    ];
    const withExtra = (off: string[] = []) =>
      fixedChecklist(streams, categories, "2030-12", "2030-12-10", { spending, off });

    it("lists them as paid, dated by their last charge this month", () => {
      const row = withExtra().find((r) => r.merchant === "mortgage");
      expect(row).toMatchObject({
        status: "paid",
        date: "2030-12-04",
        amountCents: 105000,
        categoryId: "mortgage",
      });
    });
    it("lists a category whose stream has nothing this month", () => {
      const quiet = [stream("Lease", { nextDate: "2031-01-01", categoryId: "lease" })];
      const rows = fixedChecklist(quiet, [fixed("lease")], "2030-12", "2030-12-10", {
        spending: [charge("z", "lease", "2030-12-01", 90000)],
        off: [],
      });
      expect(rows.map((r) => [r.merchant, r.status])).toEqual([["lease", "paid"]]);
    });
    it("skips categories already listed through a stream, with no spending, or are turned off", () => {
      const names = withExtra(["mortgage"]).map((r) => r.merchant);
      expect(names).not.toContain("rent");
      expect(names).not.toContain("quiet");
      expect(names).not.toContain("mortgage");
    });
  });
});
