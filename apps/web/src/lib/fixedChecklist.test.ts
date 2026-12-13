import type { Category, RecurringStream } from "@finances/core";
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
  const rows = fixedChecklist(streams, cats, "2030-12", "2030-12-10");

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
});
