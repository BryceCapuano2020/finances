import type { Category, TransactionQuery } from "@finances/core";
import { demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { asMerchant } from "../arch/asMerchant.ts";
import type { Transaction } from "./merchant.ts";
import { brandSnapshot } from "./merchant.ts";
import {
  containsQuery,
  filterTransactions,
  isEmptyQuery,
  knownIdsOnly,
  listedRows,
  mergeQuery,
  neighborId,
  queryParams,
  sameQuery,
  undoMerge,
} from "./transactionFilters.ts";

const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-12-01",
  amountCents: -1000,
  merchant: asMerchant(id),
  rawDescription: id,
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});
const food = { id: "food", name: "Groceries" } as Category;
const list = [
  tx("Corner Market", { categoryId: "food", amountCents: -6418 }),
  tx("Bluebird Coffee", { accountId: "a2", amountCents: -625, reviewed: false }),
  tx("Payroll", { amountCents: 320000, notes: "december", tagIds: ["trip"], date: "2030-12-03" }),
];
const ids = (q: TransactionQuery) => filterTransactions(list, q, [food]).map((t) => t.id);

describe("filterTransactions", () => {
  it("passes everything with an empty query", () => {
    expect(ids({}).length).toBe(3);
  });
  it("searches merchant, notes and category name", () => {
    expect(ids({ text: "bluebird" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ text: "december" })).toEqual(["Payroll"]);
    expect(ids({ text: "grocer" })).toEqual(["Corner Market"]);
  });
  it("finds a renamed row by its new or its source name", () => {
    const renamed = tx("r1", { merchant: asMerchant("Cafe"), sourceMerchant: "SQ CORNER CAFE" });
    const found = (text: string) => filterTransactions([renamed], { text }, []).length;
    expect(found("cafe")).toBe(1);
    expect(found("sq corner")).toBe(1);
  });
  it("searches by amount, sign ignored", () => {
    expect(ids({ text: "64.18" })).toEqual(["Corner Market"]);
    expect(ids({ text: "$3,200" })).toEqual(["Payroll"]);
    expect(ids({ text: "6.25" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ text: "-6.25" })).toEqual(["Bluebird Coffee"]);
  });
  it("finds an amount by the whole dollars shown or by exact cents", () => {
    for (const text of ["64", "$64", "64.18", "-$64"])
      expect(ids({ text }), text).toEqual(["Corner Market"]);
    expect(ids({ text: "6" })).toEqual(["Bluebird Coffee"]);
    expect(ids({ text: "64.19" })).toEqual([]);
  });
  it("filters by account, category, tag and review", () => {
    expect(ids({ accountIds: ["a2"] })).toEqual(["Bluebird Coffee"]);
    expect(ids({ categoryIds: ["food"] })).toEqual(["Corner Market"]);
    expect(ids({ tagIds: ["trip"] })).toEqual(["Payroll"]);
    expect(ids({ reviewed: false })).toEqual(["Bluebird Coffee"]);
    expect(ids({ reviewed: true }).length).toBe(2);
  });
  it("filters by amount size and ignores sign", () => {
    expect(ids({ minCents: 100000 })).toEqual(["Payroll"]);
    expect(ids({ minCents: 5000, maxCents: 7000 })).toEqual(["Corner Market"]);
    expect(ids({ maxCents: 700 })).toEqual(["Bluebird Coffee"]);
  });
  it("filters by direction", () => {
    expect(ids({ direction: "in" })).toEqual(["Payroll"]);
    expect(ids({ direction: "out" })).toEqual(["Corner Market", "Bluebird Coffee"]);
    expect(ids({ direction: "in", minCents: 400000 })).toEqual([]);
  });
  it("filters by date range", () => {
    expect(ids({ from: "2030-12-02" })).toEqual(["Payroll"]);
    expect(ids({ to: "2030-12-01" })).toEqual(["Corner Market", "Bluebird Coffee"]);
  });
});

describe("filter extras", () => {
  const venmo = tx("Venmo", { amountCents: -1800 });
  const titleOf = (t: Transaction) => (t.id === "Venmo" ? "Riley Chen" : t.id);
  it("searches the shown name as well as the raw merchant", () => {
    const found = (text: string) =>
      filterTransactions([venmo], { text }, [], { titleOf }).map((t) => t.id);
    expect(found("riley")).toEqual(["Venmo"]);
    expect(found("venmo")).toEqual(["Venmo"]);
  });
  it("keeps transfers out of In and Out", () => {
    const cats = [{ id: "xfer", name: "Transfer", kind: "transfer" }] as Category[];
    const move = tx("Move", { categoryId: "xfer", amountCents: -100000 });
    expect(filterTransactions([move], { direction: "out" }, cats)).toEqual([]);
    expect(filterTransactions([move], {}, cats)).toEqual([move]);
  });
  it("limits Needs review to the review queue", () => {
    const rows = [tx("A", { reviewed: false }), tx("B", { reviewed: false })];
    const got = filterTransactions(rows, { reviewed: false }, [], {
      reviewQueueIds: new Set(["A"]),
    });
    expect(got.map((t) => t.id)).toEqual(["A"]);
  });
});

describe("sameQuery", () => {
  it("ignores key order", () => {
    expect(
      sameQuery(
        { minCents: 10000, direction: "out", reviewed: false },
        { reviewed: false, minCents: 10000, direction: "out" },
      ),
    ).toBe(true);
    expect(sameQuery({ minCents: 1 }, { minCents: 2 })).toBe(false);
  });
});

describe("knownIdsOnly", () => {
  const known = {
    accountIds: new Set(["a1"]),
    categoryIds: new Set(["food"]),
    tagIds: new Set<string>(),
  };
  it("drops ids that do not exist", () => {
    expect(
      knownIdsOnly({ categoryIds: ["bogus"], accountIds: ["a1"], tagIds: ["t"], text: "x" }, known),
    ).toEqual({ accountIds: ["a1"], text: "x" });
  });
});

describe("queryParams", () => {
  it("maps the query to the API params and skips empty values", () => {
    const p = queryParams({
      text: "cafe",
      accountIds: ["a", "b"],
      categoryIds: [],
      tagIds: ["t1"],
      minCents: 100,
      maxCents: 2000,
      from: "2030-12-01",
      to: "2030-12-31",
      reviewed: false,
      direction: "in",
    });
    expect(p.get("direction")).toBe("in");
    expect(p.get("text")).toBe("cafe");
    expect(p.getAll("accountId")).toEqual(["a", "b"]);
    expect(p.has("categoryId")).toBe(false);
    expect(p.getAll("tagId")).toEqual(["t1"]);
    expect(p.get("minCents")).toBe("100");
    expect(p.get("maxCents")).toBe("2000");
    expect(p.get("from")).toBe("2030-12-01");
    expect(p.get("to")).toBe("2030-12-31");
    expect(p.get("reviewed")).toBe("false");
  });
  it("is empty for an empty query", () => {
    expect([...queryParams({}).keys()]).toEqual([]);
    expect(isEmptyQuery({})).toBe(true);
    expect(isEmptyQuery({ text: "  " })).toBe(true);
    expect(isEmptyQuery({ text: "x" })).toBe(false);
    expect(isEmptyQuery({ direction: "out" })).toBe(false);
  });
});

describe("neighborId", () => {
  const order = ["a", "b", "c"];
  it("moves and clamps", () => {
    expect(neighborId(order, "a", 1)).toBe("b");
    expect(neighborId(order, "c", 1)).toBe("c");
    expect(neighborId(order, "a", -1)).toBe("a");
  });
  it("starts at the first or last when nothing is selected", () => {
    expect(neighborId(order, null, 1)).toBe("a");
    expect(neighborId(order, null, -1)).toBe("c");
    expect(neighborId([], null, 1)).toBeNull();
  });
});

describe("listedRows", () => {
  it("drops a pending row whose posted twin is listed", () => {
    const rows = [
      tx("Lantern Pending", { amountCents: -163, pending: true, merchant: asMerchant("Lantern") }),
      tx("Lantern Posted", { amountCents: -163, merchant: asMerchant("Lantern") }),
      tx("Other Pending", { amountCents: -500, pending: true }),
    ];
    const snapshot = brandSnapshot({ ...demoSnapshot(), transactions: [] });
    expect(listedRows(snapshot, rows).map((t) => t.id)).toEqual([
      "Lantern Posted",
      "Other Pending",
    ]);
  });
});

describe("saved filter merge and undo", () => {
  const saved: TransactionQuery = { minCents: 10_000, direction: "out", categoryIds: ["food"] };
  const mine: TransactionQuery = { text: "Harbor", reviewed: false, categoryIds: ["rent"] };

  it("adds the saved conditions and keeps the rest", () => {
    expect(mergeQuery(mine, saved).query).toEqual({
      text: "Harbor",
      reviewed: false,
      minCents: 10_000,
      direction: "out",
      categoryIds: ["rent", "food"],
    });
  });

  it("undoes only what the saved filter added", () => {
    const on = mergeQuery(mine, saved);
    expect(containsQuery(on.query, saved)).toBe(true);
    expect(undoMerge(on.query, on.undo)).toEqual(mine);
  });

  it("keeps a review flag the user already held", () => {
    const on = mergeQuery({ reviewed: false }, { reviewed: false, minCents: 10_000 });
    expect(undoMerge(on.query, on.undo)).toEqual({ reviewed: false });
  });

  it("restores a minimum the chip overwrote", () => {
    const on = mergeQuery({ minCents: 5000 }, saved);
    expect(on.query.minCents).toBe(10_000);
    expect(undoMerge(on.query, on.undo).minCents).toBe(5000);
  });

  it("keeps a category id the user already held", () => {
    const on = mergeQuery({ categoryIds: ["food"] }, saved);
    expect(undoMerge(on.query, on.undo).categoryIds).toEqual(["food"]);
  });

  it("leaves a condition the user changed after applying", () => {
    const on = mergeQuery({}, saved);
    expect(undoMerge({ ...on.query, minCents: 200 }, on.undo).minCents).toBe(200);
  });

  it("does not report an empty or absent saved filter as applied", () => {
    expect(containsQuery(mine, saved)).toBe(false);
    expect(containsQuery(mine, {})).toBe(false);
  });
});
