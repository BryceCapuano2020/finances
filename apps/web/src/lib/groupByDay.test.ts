import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../fixtures.ts";
import { groupByDay, otherInRange, shouldGrow, splitOther, takeRows } from "./groupByDay.ts";
import { asMerchant, type Transaction } from "./merchant.ts";

const tx = (id: string, date: string, amountCents: number, reviewed = true): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed,
});

describe("groupByDay", () => {
  it("groups newest day first ", () => {
    const groups = groupByDay([
      tx("a", "2030-12-09", -500),
      tx("b", "2030-12-10", -100),
      tx("c", "2030-12-09", 1500),
    ]);
    expect(groups.map((g) => g.date)).toEqual(["2030-12-10", "2030-12-09"]);
    expect(groups[1]?.items.map((t) => t.id)).toEqual(["a", "c"]);
  });
});

describe("splitOther", () => {
  const kinds = new Map([
    ["transfer", "transfer"],
    ["paychecks", "income"],
  ]);
  it("keeps only real transfers in the group", () => {
    const rows = [
      { ...tx("t", "2030-12-07", -100), categoryId: "transfer" },
      { ...tx("p", "2030-12-07", 300), categoryId: "paychecks" },
      tx("u", "2030-12-07", -14),
    ];
    const split = splitOther(rows, kinds);
    expect(split.transfers.map((t) => t.id)).toEqual(["t"]);
    expect(split.rest.map((t) => t.id)).toEqual(["p", "u"]);
  });
});

describe("otherInRange", () => {
  it("collects uncounted rows across a month boundary", () => {
    const snapshot = demoSnapshot();
    const days = otherInRange(snapshot, "2030-12-01", "2030-12-31");
    expect(days.get("2030-12-07")?.length).toBeGreaterThan(0);
    expect(otherInRange(snapshot, "2030-12-08", "2030-12-09").has("2030-12-07")).toBe(false);
  });
});

describe("takeRows", () => {
  const groups = groupByDay([
    tx("a", "2026-01-03", 1),
    tx("b", "2026-01-03", 1),
    tx("c", "2026-01-02", 1),
  ]);

  it("cuts the last day group at the row limit", () => {
    const taken = takeRows(groups, 1);
    expect(taken.map((g) => g.items.map((t) => t.id))).toEqual([["a"]]);
  });

  it("keeps the same list when every row fits", () => {
    expect(takeRows(groups, 3)).toBe(groups);
  });

  it("keeps whole groups it does not cut", () => {
    expect(takeRows(groups, 2)[0]).toBe(groups[0]);
  });
});

describe("shouldGrow", () => {
  it("waits while a query is loading, even with rows left", () => {
    expect(shouldGrow(30, 500, true)).toBe(false);
  });

  it("grows once loaded while rows are left", () => {
    expect(shouldGrow(30, 500, false)).toBe(true);
  });

  it("stops when every row shows", () => {
    expect(shouldGrow(500, 500, false)).toBe(false);
  });
});
