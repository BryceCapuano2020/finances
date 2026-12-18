import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { billsView } from "../views/bills.ts";
import { categoryAverages, flexibleAverage, projectedFlexibleCents } from "./averages.ts";
import { billsLeftCents } from "./bills.ts";
import { calendarMonth, upcomingBillCents } from "./calendar.ts";
import { projectedSpendCents, rangeAverages, vsAverageCents } from "./figures.ts";
import { includedFlexible } from "./flexible.ts";
import { heroFigures } from "./hero.ts";

const snapshot = demoSnapshot();
const month = DEMO_TODAY.slice(0, 7);

describe("projectedSpendCents", () => {
  it("is spent so far plus the rest of the month", () => {
    const projected = projectedSpendCents(snapshot, month, DEMO_TODAY);
    const spent = heroFigures(snapshot, month, DEMO_TODAY).spentCents;
    expect(projected).not.toBeNull();
    expect(projected ?? 0).toBeGreaterThan(spent);
  });
  it("is null for a past or an upcoming month", () => {
    expect(projectedSpendCents(snapshot, "2026-11", DEMO_TODAY)).toBeNull();
    expect(projectedSpendCents(snapshot, "2027-01", DEMO_TODAY)).toBeNull();
  });
  it("is what projected cash flow spends", () => {
    const flow = cashFlow(snapshot, `${month}-01`, `${month}-31`, {
      today: DEMO_TODAY,
      projected: true,
    });
    expect(flow.expenseCents).toBe(projectedSpendCents(snapshot, month, DEMO_TODAY));
  });
});

describe("rangeAverages", () => {
  it("matches the per category averages for a whole month", () => {
    const own = new Map(
      categoryAverages(snapshot, month, DEMO_TODAY).map((a) => [a.categoryId, a]),
    );
    const range = rangeAverages(snapshot, `${month}-01`, `${month}-31`, DEMO_TODAY);
    for (const [id, a] of own) {
      expect(range.get(id)?.avgCents ?? 0).toBe(a.avgMonthCents);
      expect(range.get(id)?.toDateCents ?? 0).toBe(a.avgToDateCents);
    }
  });
  it("prorates a week by days, never adds whole months", () => {
    const week = rangeAverages(snapshot, "2026-11-25", "2026-12-01", DEMO_TODAY);
    const nov = categoryAverages(snapshot, "2026-11", DEMO_TODAY);
    const dec = categoryAverages(snapshot, "2026-12", DEMO_TODAY);
    for (const [id, a] of week) {
      const n = nov.find((x) => x.categoryId === id)?.avgMonthCents ?? 0;
      const d = dec.find((x) => x.categoryId === id)?.avgMonthCents ?? 0;
      expect(a.avgCents).toBeLessThanOrEqual(n + d);
      expect(a.avgCents).toBe(Math.round((n * 6) / 30) + Math.round((d * 1) / 31));
    }
  });
  it("feeds the cash flow nodes", () => {
    const flow = cashFlow(snapshot, `${month}-01`, `${month}-31`, { today: DEMO_TODAY });
    const own = categoryAverages(snapshot, month, DEMO_TODAY);
    for (const node of flow.nodes.filter((n) => n.kind === "category")) {
      const a = own.find((x) => x.categoryId === node.categoryId);
      expect(node.avgCents ?? 0).toBe(a?.avgMonthCents ?? 0);
      expect(node.usualCents ?? 0).toBe(a?.avgToDateCents ?? 0);
    }
  });
  it("keeps the flexible total on one definition", () => {
    const flex = flexibleAverage(snapshot, month, DEMO_TODAY);
    expect(flex.monthCents).toBeGreaterThan(0);
  });
});

describe("the average is the sum of the category averages", () => {
  const sumOf = (
    rows: ReturnType<typeof categoryAverages>,
    pick: "avgMonthCents" | "avgToDateCents",
  ) => rows.reduce((total, a) => total + a[pick], 0);

  it.each(["2026-11", "2026-12", "2027-01"])("for flexible spending in %s", (m) => {
    const flexible = includedFlexible(snapshot);
    const cmp = comparePeriod(flexible, periodOf("month", `${m}-01`), DEMO_TODAY, "usual");
    const rows = categoryAverages(flexible, m, DEMO_TODAY);
    expect(cmp.referenceTotalCents).toBe(sumOf(rows, "avgMonthCents"));
    expect(flexibleAverage(snapshot, m, DEMO_TODAY).monthCents).toBe(sumOf(rows, "avgMonthCents"));
    if (m === month) expect(cmp.referenceToDateCents).toBe(sumOf(rows, "avgToDateCents"));
  });

  it("for all spending", () => {
    const cmp = comparePeriod(snapshot, periodOf("month", DEMO_TODAY), DEMO_TODAY, "usual");
    const rows = categoryAverages(snapshot, month, DEMO_TODAY);
    expect(cmp.referenceTotalCents).toBe(sumOf(rows, "avgMonthCents"));
    expect(cmp.referenceToDateCents).toBe(sumOf(rows, "avgToDateCents"));
  });

  it("for a week, the daily average times seven", () => {
    const flexible = includedFlexible(snapshot);
    const week = periodOf("week", DEMO_TODAY);
    const cmp = comparePeriod(flexible, week, DEMO_TODAY, "usual");
    const rows = [...rangeAverages(flexible, week.start, week.end, DEMO_TODAY).values()];
    expect(cmp.referenceTotalCents).toBe(rows.reduce((total, a) => total + a.avgCents, 0));
  });
});

describe("projected flexible", () => {
  it("is what the flexible rows of projected cash flow add up to", () => {
    const known = new Set(snapshot.categories.map((c) => c.id));
    const outOnly = {
      ...snapshot,
      transactions: snapshot.transactions.filter(
        (t) => known.has(t.categoryId ?? "") || t.amountCents < 0,
      ),
    };
    const flow = cashFlow(outOnly, `${month}-01`, `${month}-31`, {
      today: DEMO_TODAY,
      projected: true,
    });
    const flexible = new Set(
      includedFlexible(outOnly)
        .categories.filter((c) => c.variability === "flexible")
        .map((c) => c.id),
    );
    const rows = flow.nodes
      .filter((n) => flexible.has(n.categoryId ?? "") || n.categoryId === "Uncategorized")
      .reduce((total, n) => total + (n.kind === "netIn" ? -n.valueCents : n.valueCents), 0);
    expect(rows).toBe(projectedFlexibleCents(outOnly, month, DEMO_TODAY));
  });
});

describe("rangeAverages for a finished month", () => {
  it("reads by-today as the whole average for every category", () => {
    const averages = rangeAverages(snapshot, "2026-11-01", "2026-11-30", "2026-11-30");
    const groceries = averages.get("groceries");
    expect(groceries?.avgCents).toBeGreaterThan(0);
    for (const a of averages.values()) expect(a.toDateCents).toBe(a.avgCents);
  });
});

describe("bills due", () => {
  it("keeps Bills left to the Bills card while the calendar lists every unpaid bill (owner decision 2026-12-15)", () => {
    const onCalendar = calendarMonth(snapshot, month, DEMO_TODAY)
      .filter((d) => d.inMonth)
      .flatMap((d) => d.bills.filter((b) => !b.paid))
      .reduce((total, b) => total + b.amountCents, 0);
    expect(onCalendar).toBe(16600);
    expect(billsLeftCents(snapshot, month, DEMO_TODAY)).toBe(1600);
    expect(billsLeftCents(snapshot, month, DEMO_TODAY)).toBe(
      billsView(snapshot, month, DEMO_TODAY, { whole: false }).leftCents,
    );
  });

  it("projects every bill due, fixed or not, beyond Bills left (owner decision 2026-12-15)", () => {
    const due = [...upcomingBillCents(snapshot, month, DEMO_TODAY).values()].reduce(
      (a, b) => a + b,
      0,
    );
    expect(due).toBe(16600);
    expect(billsLeftCents(snapshot, month, DEMO_TODAY)).toBeLessThan(due);
  });

  it("does not go up when the paid rent moves to Shopping", () => {
    const moved = {
      ...snapshot,
      transactions: snapshot.transactions.map((t) =>
        t.categoryId === "rent" && t.date.startsWith(month) ? { ...t, categoryId: "shopping" } : t,
      ),
    };
    expect(billsLeftCents(moved, month, DEMO_TODAY)).toBeLessThanOrEqual(
      billsLeftCents(snapshot, month, DEMO_TODAY),
    );
  });

  it("projects the gas and electric bill into January from its history", () => {
    const due = calendarMonth(snapshot, "2027-01", DEMO_TODAY).find((d) => d.date === "2027-01-09");
    expect(due?.bills).toMatchObject([{ categoryId: "utilities" }]);
    const total = [...upcomingBillCents(snapshot, "2027-01", DEMO_TODAY).values()].reduce(
      (a, b) => a + b,
      0,
    );
    expect(billsLeftCents(snapshot, "2027-01", DEMO_TODAY)).toBe(total);
    expect(total).toBeGreaterThan(220100);
  });
});

describe("vsAverageCents", () => {
  it("is positive when spent more than the average, in whole dollars", () => {
    expect(vsAverageCents(21040, 7130)).toBe(13900);
    expect(vsAverageCents(-72500, 25900)).toBe(-98400);
    expect(vsAverageCents(100, 100)).toBe(0);
  });
});

describe("vsAverageCents rounds once", () => {
  it("subtracts exact cents before rounding", () => {
    expect(vsAverageCents(10551, 10049)).toBe(500);
  });
});
