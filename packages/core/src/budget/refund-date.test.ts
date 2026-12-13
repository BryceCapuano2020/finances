import { describe, expect, it } from "vitest";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { calendarMonth } from "./calendar.ts";
import { spendingRowsIn } from "./spend.ts";

const snap = withSnapshot({
  asOf: "2030-12-10",
  accounts: [account({ id: "a1" })],
  categories: [category({ id: "shop", name: "Shopping" })],
  transactions: [
    tx({ id: "rent", categoryId: "shop", amountCents: -200000, date: "2030-12-01" }),
    tx({ id: "ret", categoryId: "shop", amountCents: 90000, date: "2030-12-07" }),
  ],
});

describe("a refund keeps its own date", () => {
  it("nets on the day it arrived, never on the charge it offsets", () => {
    const days = new Map(
      calendarMonth(snap, "2030-12", "2030-12-10").map((d) => [d.date, d.spentCents]),
    );
    expect(days.get("2030-12-01")).toBe(200000);
    expect(days.get("2030-12-07")).toBe(-90000);
  });
  it("lists rows at their own dates", () => {
    const dates = spendingRowsIn(snap, "2030-12-01", "2030-12-31").map((t) => t.date);
    expect(dates.sort()).toEqual(["2030-12-01", "2030-12-07"]);
  });
});
