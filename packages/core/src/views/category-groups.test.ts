import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { breakdownView } from "../budget/hero.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { periodOf } from "../period/period.ts";
import { cashFlowViews } from "./cash-flow.ts";
import { categoryGroupsView } from "./category-groups.ts";
import { shownCents, sumCents } from "./rounding.ts";

const DEMO_MONTH_FROM = periodOf("month", DEMO_TODAY).start;
const DEMO_MONTH_TO = periodOf("month", DEMO_TODAY).end;
const MONTH_FROM = "2026-12-01";
const MONTH_TO = "2026-12-31";

const snapshot = ledger({
  asOf: "2026-12-15",
  accounts: [account({ id: "a1" })],
  categories: [
    category({ id: "dining", name: "Dining" }),
    category({ id: "rent", name: "Rent" }),
    category({ id: "misc", name: "Misc", group: "Other" }),
    category({ id: "pay", name: "Paychecks", kind: "income" }),
    category({ id: "moves", name: "Moves", kind: "transfer" }),
  ],
  transactions: [
    spend("d1", "2026-12-02", 250),
    spend("d2", "2026-12-02", 149),
    spend("d3", "2026-12-03", 150),
    spend("r1", "2026-12-01", 120000, "rent"),
    spend("m1", "2026-12-04", 9000, "misc"),
    tx({ id: "u1", date: "2026-12-05", amountCents: -999, categoryId: null }),
    tx({ id: "p1", date: "2026-12-06", amountCents: 250050, categoryId: "pay" }),
    tx({ id: "t1", date: "2026-12-07", amountCents: -5000, categoryId: "moves" }),
  ],
});

const listed = snapshot.transactions;
const view = (whole = true) => categoryGroupsView(snapshot, listed, { whole });

describe("categoryGroupsView order", () => {
  it("lists spending largest first, Other group after, then Uncategorized, income, transfers", () => {
    expect(view().map((g) => g.name)).toEqual([
      "Rent",
      "Dining",
      "Misc",
      "Uncategorized",
      "Paychecks",
      "Moves",
    ]);
  });

  it("tags each heading with its section", () => {
    expect(view().map((g) => g.section)).toEqual([
      "spending",
      "spending",
      "spending",
      "uncategorized",
      "income",
      "transfer",
    ]);
  });
});

describe("categoryGroupsView totals", () => {
  it("counts rows per heading", () => {
    const counts = Object.fromEntries(view().map((g) => [g.name, g.count]));
    expect(counts).toEqual({
      Rent: 1,
      Dining: 3,
      Misc: 1,
      Uncategorized: 1,
      Paychecks: 1,
      Moves: 1,
    });
  });

  it("shows income as money in and gives transfers no total", () => {
    const byName = Object.fromEntries(view().map((g) => [g.name, g.cents]));
    expect(byName.Paychecks).toBe(-250100);
    expect(byName.Moves).toBe(0);
  });

  it("makes the exact rows of each heading add up to its total", () => {
    for (const g of view(false)) {
      const shown = g.rows.flatMap((r) => (r.shownCents === null ? [] : [r.shownCents]));
      expect(0 - sumCents(shown)).toBe(g.cents);
    }
  });

  it("rounds Dining's 549 cents to 500 and shows each row its own rounded amount", () => {
    const dining = view().find((g) => g.name === "Dining");
    expect(dining?.cents).toBe(500);
    expect(dining?.rows.map((r) => [r.id, r.shownCents])).toEqual([
      ["d3", -200],
      ["d1", -300],
      ["d2", -100],
    ]);
  });

  it("keeps exact cents when whole dollars are off", () => {
    const dining = view(false).find((g) => g.name === "Dining");
    expect(dining?.cents).toBe(549);
  });
});

describe("categoryGroupsView matches Breakdown and Cash flow", () => {
  it("gives each spending heading its Breakdown slice", () => {
    const { slices } = breakdownView(snapshot, MONTH_FROM, MONTH_TO);
    const all = [...slices, ...slices.flatMap((s) => s.inside ?? [])];
    const sliceOf = new Map(all.map((s) => [s.categoryId ?? "", s.cents]));
    for (const g of view().filter((x) => x.section !== "income" && x.section !== "transfer"))
      expect(g.cents).toBe(sliceOf.get(g.categoryId ?? "") ?? Number.NaN);
  });

  it("gives the income heading the Cash flow Paychecks figure on the demo data", () => {
    const demo = demoSnapshot();
    const flow = cashFlowViews(demo, DEMO_MONTH_FROM, DEMO_MONTH_TO, DEMO_TODAY).soFar;
    const paychecks = flow.nodes.find((n) => n.kind === "income" && n.label === "Paychecks");
    const groups = categoryGroupsView(
      demo,
      demo.transactions.filter((t) => t.date >= DEMO_MONTH_FROM && t.date <= DEMO_MONTH_TO),
    );
    const income = groups.find((g) => g.name === "Paychecks");
    expect(paychecks).toBeDefined();
    const landed = (paychecks?.valueCents ?? Number.NaN) - (paychecks?.projectedCents ?? 0);
    expect(-(income?.cents ?? 0)).toBe(shownCents(landed));
  });
});

describe("categoryGroupsView on the demo data", () => {
  it("adds each heading to its Breakdown slice for the month", () => {
    const demo = demoSnapshot();
    const month = demo.transactions.filter(
      (t) => t.date >= DEMO_MONTH_FROM && t.date <= DEMO_MONTH_TO,
    );
    const groups = categoryGroupsView(demo, month);
    const b = breakdownView(demo, DEMO_MONTH_FROM, DEMO_MONTH_TO);
    const slices = [...b.slices, ...b.slices.flatMap((s) => s.inside ?? [])];
    for (const s of slices.filter((x) => x.categoryId))
      expect(groups.find((g) => g.categoryId === s.categoryId)?.cents).toBe(s.cents);
  });
});

describe("categoryGroupsView over a week and a year", () => {
  const demo = demoSnapshot();
  const week = periodOf("week", DEMO_TODAY);
  const year = periodOf("year", DEMO_TODAY);
  const ranges = [
    ["week", week.start, week.end],
    ["year", year.start, year.end],
  ] as const;
  it.each(ranges)("matches the Breakdown slices for a %s", (_name, from, to) => {
    const groups = categoryGroupsView(
      demo,
      demo.transactions.filter((t) => t.date >= from && t.date <= to),
    );
    const { slices } = breakdownView(demo, from, to);
    const all = [...slices, ...slices.flatMap((s) => s.inside ?? [])].filter((s) => s.categoryId);
    expect(all.length).toBeGreaterThan(0);
    for (const s of all)
      expect(groups.find((g) => g.categoryId === s.categoryId)?.cents).toBe(s.cents);
  });

  it.each(ranges)(
    "adds the shown rows up to each heading for a %s when cents show",
    (_n, from, to) => {
      const rows = demo.transactions.filter((t) => t.date >= from && t.date <= to);
      for (const g of categoryGroupsView(demo, rows, { whole: false })) {
        const shown = g.rows.flatMap((r) => (r.shownCents === null ? [] : [r.shownCents]));
        expect(0 - sumCents(shown)).toBe(g.cents);
      }
    },
  );
});

describe("categoryGroupsView with a split row", () => {
  const split = ledger({
    asOf: "2026-12-15",
    categories: [category({ id: "food" }), category({ id: "home" })],
    transactions: [
      tx({
        id: "s1",
        date: "2026-12-03",
        amountCents: -10000,
        categoryId: null,
        splits: [
          { categoryId: "food", amountCents: -6000 },
          { categoryId: "home", amountCents: -4000 },
        ],
      }),
    ],
  });

  it("lists the row under each category with that line's amount", () => {
    const groups = categoryGroupsView(split, split.transactions);
    expect(groups.map((g) => [g.name, g.cents, g.count])).toEqual([
      ["food", 6000, 1],
      ["home", 4000, 1],
    ]);
    expect(groups.map((g) => g.rows[0]?.shownCents)).toEqual([-6000, -4000]);
    expect(groups.every((g) => g.rows[0]?.partial)).toBe(true);
  });
});

describe("categoryGroupsView with no rows", () => {
  it("has no headings", () => {
    expect(categoryGroupsView(snapshot, [])).toEqual([]);
  });
});

describe("categoryGroupsView with a person payment", () => {
  const paid = ledger({
    asOf: "2026-12-15",
    categories: [category({ id: "food" })],
    transactions: [
      spend("f1", "2026-12-03", 2000, "food"),
      tx({
        id: "dana",
        date: "2026-12-03",
        amountCents: 4000,
        categoryId: null,
        providerCategory: "TRANSFER_IN_OTHER_TRANSFER_IN",
      }),
    ],
  });

  it("gives the payment no figure and keeps the heading equal to the counted rows", () => {
    const groups = categoryGroupsView(paid, paid.transactions, { whole: false });
    const rows = groups.flatMap((g) => g.rows);
    expect(rows.find((r) => r.id === "dana")?.shownCents).toBeNull();
    for (const g of groups) {
      const shown = g.rows.flatMap((r) => (r.shownCents === null ? [] : [r.shownCents]));
      expect(0 - sumCents(shown)).toBe(g.cents);
    }
  });
});

describe("categoryGroupsView apportions headings like the Breakdown", () => {
  // Seven categories of $0.60 and $0.50 steps. Rounded alone they would not add up.
  const ids = ["a", "b", "c", "d", "e", "f", "g"];
  const cents = [1060, 1050, 1040, 1030, 1020, 1010, 1005];
  const cramped = ledger({
    asOf: "2026-12-15",
    categories: ids.map((id) => category({ id, name: id })),
    transactions: ids.map((id, i) => spend(`x${id}`, "2026-12-02", cents[i] ?? 0, id)),
  });

  it("gives every heading its Breakdown slice, with the rows inside Other", () => {
    const groups = categoryGroupsView(cramped, cramped.transactions);
    const { slices, totalCents } = breakdownView(cramped, "2026-12-01", "2026-12-31");
    const all = [...slices, ...slices.flatMap((s) => s.inside ?? [])].filter((s) => s.categoryId);
    expect(all).toHaveLength(ids.length);
    for (const s of all)
      expect(groups.find((g) => g.categoryId === s.categoryId)?.cents).toBe(s.cents);
    expect(sumCents(groups.map((g) => g.cents))).toBe(totalCents);
  });
});

describe("a split row that is not counted", () => {
  const split = tx({
    id: "off",
    date: "2026-12-08",
    amountCents: -900,
    categoryId: "dining",
    countAsSpending: false,
    splits: [
      { categoryId: "rent", amountCents: -600 },
      { categoryId: "dining", amountCents: -300 },
    ],
  });
  const books = { ...snapshot, transactions: [split] };
  const heading = (categoryIds?: string[]) =>
    categoryGroupsView(books, books.transactions, { categoryIds }).map((g) => g.name);

  it("stays under the row's own category when no category filter is set", () => {
    expect(heading()).toEqual(["Dining"]);
  });

  it("goes under the filtered part's category", () => {
    expect(heading(["rent"])).toEqual(["Rent"]);
  });
});
