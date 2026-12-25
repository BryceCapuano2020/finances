import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { breakdownView } from "../budget/hero.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { account, category, line, stream, tx } from "../insights/testkit.ts";
import { formatNet } from "../money.ts";
import { calendarView, countedByParent, countedSpentCents, dayTotals } from "./spending.ts";

const rows = [
  tx({ id: "1", amountCents: -250, categoryId: "dining", date: "2026-12-02" }),
  tx({ id: "2", amountCents: -149, categoryId: "dining", date: "2026-12-02" }),
  tx({ id: "3", amountCents: -150, categoryId: "dining", date: "2026-12-02" }),
];

const breakdown = (snapshot: ReturnType<typeof ledger>) =>
  breakdownView(snapshot, "2026-12-01", "2026-12-31");

describe("the month breakdown", () => {
  it("rounds each row once and the total from exact cents once", () => {
    const view = breakdown(ledger({ asOf: "2026-12-15", transactions: rows }));
    expect(view.slices.map((s) => s.cents)).toEqual([500]);
    expect(view.totalCents).toBe(500);
  });

  it("nets uncategorized money in against uncategorized spending", () => {
    const view = breakdown(
      ledger({
        asOf: "2026-12-15",
        transactions: [
          tx({ id: "u1", amountCents: -14800, categoryId: null, date: "2026-12-04" }),
          tx({ id: "u2", amountCents: 2000, categoryId: null, date: "2026-12-05" }),
          tx({ id: "u3", amountCents: 3000, categoryId: null, date: "2026-12-06" }),
        ],
      }),
    );
    expect(view.slices.map((s) => [s.name, s.cents])).toEqual([["Uncategorized", 9800]]);
    expect(view.totalCents).toBe(9800);
  });
});

describe("calendarView", () => {
  const snapshot = ledger({
    asOf: "2026-12-15",
    accounts: [account({ id: "a1" })],
    transactions: [
      ...rows,
      tx({ id: "4", amountCents: -4040, categoryId: "dining", date: "2026-12-05" }),
      tx({ id: "5", amountCents: -4040, categoryId: "dining", date: "2026-12-09" }),
      tx({ id: "6", amountCents: 1000, categoryId: null, date: "2026-12-10" }),
      tx({ id: "7", amountCents: -3333, categoryId: null, date: "2026-12-11" }),
    ],
  });

  it("adds the day totals up to the Breakdown total when cents show", () => {
    const view = calendarView(snapshot, "2026-12", "2026-12-15", { whole: false });
    const days = view.days.filter((day) => day.inMonth).reduce((t, day) => t + day.spentCents, 0);
    expect(days).toBe(view.totalCents);
    const whole = calendarView(snapshot, "2026-12", "2026-12-15");
    expect(whole.totalCents).toBe(breakdown(snapshot).totalCents);
  });

  it("shows a day as the sum of its rows' own rounded amounts", () => {
    const view = calendarView(
      ledger({ asOf: "2026-12-15", transactions: rows }),
      "2026-12",
      "2026-12-15",
    );
    expect(view.days.find((day) => day.date === "2026-12-02")?.spentCents).toBe(600);
  });

  it("keeps future bills out of day and month spending", () => {
    const withBill = ledger({
      asOf: "2026-12-15",
      categories: [category({ id: "rent", variability: "fixed" })],
      budget: [line({ categoryId: "rent", plannedCents: 100000 })],
      recurring: [
        stream({
          id: "s",
          categoryId: "rent",
          merchant: "Landlord",
          amountCents: -100000,
          lastDate: "2026-11-20",
          nextDate: "2026-12-20",
        }),
      ],
      transactions: [spend("x", "2026-12-03", 5000, "rent")],
    });
    const view = calendarView(withBill, "2026-12", "2026-12-15");
    const due = view.days.find((day) => day.date === "2026-12-20");
    expect(due).toMatchObject({ spentCents: 0, futureBillCents: 100000 });
    expect(view.totalCents).toBe(5000);
    expect(view.futureBillCents).toBe(100000);
  });
});

const DAY = "2026-12-02";
const at = (id: string, amountCents: number, over: Partial<Transaction> = {}) =>
  tx({ id, amountCents, categoryId: "dining", date: DAY, ...over });
const snap = (transactions: Transaction[], over: Partial<Snapshot> = {}) =>
  ledger({ asOf: "2026-12-15", transactions, ...over });
const ids = (rows: Transaction[]) => rows.map((t) => t.id);

describe("countedSpentCents", () => {
  it("adds two charges as spending", () => {
    const rows = [at("a", -4_000), at("b", -2_500)];
    const cents = countedSpentCents(snap(rows), ids(rows), "2026-12");
    expect(cents).toBe(6_500);
    expect(formatNet(cents)).toBe("$65");
  });

  it("nets money in below zero and shows it with a plus", () => {
    const rows = [at("a", -1_600), at("b", 9_000)];
    const cents = countedSpentCents(snap(rows), ids(rows), "2026-12");
    expect(cents).toBe(-7_400);
    expect(formatNet(cents)).toBe("+$74");
  });

  it("counts only the rows asked for, and nothing for a row that does not count", () => {
    const rows = [at("a", -4_000), at("b", -2_500), at("held", -900, { countAsSpending: false })];
    expect(countedSpentCents(snap(rows), ["a", "held"], "2026-12")).toBe(4_000);
  });

  it("counts a charge net of its confirmed payback", () => {
    const rows = [at("gear", -12_000), at("friend", 4_500, { categoryId: null })];
    const links = [{ id: "l", chargeId: "gear", paybackId: "friend", confirmed: true }];
    expect(countedSpentCents(snap(rows, { paybackLinks: links }), ["gear"], "2026-12")).toBe(7_500);
  });
});

describe("dayTotals", () => {
  const rows = [at("a", -250), at("b", -149), at("c", -150)];

  it("shows each row its own rounded amount and the day is their sum", () => {
    const shown = dayTotals(snap(rows), rows);
    expect(shown.totals.get(DAY)).toBe(600);
    expect(ids(rows).map((id) => shown.rows.get(id))).toEqual([-300, -100, -200]);
    expect(shown.partial.size).toBe(0);
  });

  it("never apportions: a $1.71 row shows $2 even when its day total rounds lower", () => {
    const tea = [at("tea", -171), at("cafe", -171), at("bus", -171)];
    const shown = dayTotals(snap(tea), tea);
    expect(ids(tea).map((id) => shown.rows.get(id))).toEqual([-200, -200, -200]);
    expect(shown.totals.get(DAY)).toBe(600);
  });

  it("keeps exact cents when cents are shown", () => {
    const shown = dayTotals(snap(rows), rows, { whole: false });
    expect(shown.totals.get(DAY)).toBe(549);
    expect(shown.rows.get("b")).toBe(-149);
  });

  it("rounds half a dollar of spending up", () => {
    const half = [at("a", -1_250)];
    expect(dayTotals(snap(half), half).totals.get(DAY)).toBe(1_300);
  });

  it("leaves out income and rows that are not shown", () => {
    const list = [...rows, at("pay", 300_000, { categoryId: "pay" })];
    const shown = dayTotals(snap(list), [rows[0] as Transaction, list[3] as Transaction]);
    expect(shown.totals.get(DAY)).toBe(300);
    expect(shown.rows.has("pay")).toBe(false);
  });

  it("gives no figure to a person payment, so the rows shown add up to the day", () => {
    const list = [
      at("lunch", -2_000),
      at("dana", 4_000, { categoryId: null, providerCategory: "TRANSFER_IN_OTHER_TRANSFER_IN" }),
    ];
    const shown = dayTotals(snap(list), list);
    expect(shown.rows.has("dana")).toBe(false);
    const counted = list.flatMap((t) => shown.rows.get(t.id) ?? []);
    expect(-counted.reduce((a, b) => a + b, 0)).toBe(shown.totals.get(DAY));
  });

  it("shows the counted part of a charge with a payback and marks it partial", () => {
    const list = [at("gear", -10_040), at("friend", 4_500, { categoryId: null }), at("cafe", -360)];
    const links = [{ id: "l", chargeId: "gear", paybackId: "friend", confirmed: true }];
    const shown = dayTotals(snap(list, { paybackLinks: links }), list);
    expect(shown.partial).toEqual(new Set(["gear"]));
    expect(shown.rows.get("gear")).toBe(-5_500);
    expect(shown.rows.get("cafe")).toBe(-400);
    expect(shown.totals.get(DAY)).toBe(5_900);
  });

  it("shows the counted line of a split row and marks it partial", () => {
    const split = at("s", -10_000, {
      splits: [
        { categoryId: "dining", amountCents: -7_000 },
        { categoryId: "pay", amountCents: -3_000 },
      ],
    });
    const shown = dayTotals(snap([split]), [split]);
    expect(shown.rows.get("s")).toBe(-7_000);
    expect(shown.partial.has("s")).toBe(true);
    expect(shown.totals.get(DAY)).toBe(7_000);
  });

  it("matches the exact calendar cell on every day when all rows show", () => {
    const list = [...rows, spend("d", "2026-12-05", 4_040), spend("e", "2026-12-09", 1_000)];
    const s = snap(list);
    const exact = { whole: false };
    const shown = dayTotals(s, list, exact);
    for (const day of calendarView(s, "2026-12", "2026-12-15", exact).days.filter((d) => d.inMonth))
      expect(shown.totals.get(day.date) ?? 0).toBe(day.spentCents);
  });

  it("shows the calendar cell the same figure as the list for that day", () => {
    const list = [...rows, spend("d", "2026-12-05", 4_040), spend("e", "2026-12-09", 1_000)];
    const s = snap(list);
    const cell = calendarView(s, "2026-12", "2026-12-15").days.find((d) => d.date === DAY);
    expect(dayTotals(s, list).totals.get(DAY)).toBe(600);
    expect(cell?.spentCents).toBe(600);
  });
});

describe("countedByParent", () => {
  it("gives a split row the sum of its counted lines and each line its own", () => {
    const split = at("s", -10_000, {
      splits: [
        { categoryId: "dining", amountCents: -7_000 },
        { categoryId: "pay", amountCents: -3_000 },
      ],
    });
    const amounts = countedByParent(snap([split]), ["2026-12"]);
    expect(amounts.get("s")).toBe(-7_000);
    expect(amounts.get("s#0")).toBe(-7_000);
    expect(amounts.has("s#1")).toBe(false);
  });

  it("leaves out held rows and income, and keeps pending rows", () => {
    const list = [
      at("a", -2_500),
      at("held", -900, { countAsSpending: false }),
      at("pay", 300_000, { categoryId: "pay" }),
      at("pending", -700, { pending: true }),
    ];
    expect([...countedByParent(snap(list), ["2026-12"]).keys()].sort()).toEqual(["a", "pending"]);
  });

  it("gives the same amounts for a repeated call and follows a changed snapshot", () => {
    const list = [at("a", -2_500), at("b", -4_000)];
    const s = snap(list);
    expect(countedByParent(s, ["2026-12"])).toEqual(countedByParent(s, ["2026-12"]));
    const without = snap(list.slice(1));
    expect(countedByParent(without, ["2026-12"]).has("a")).toBe(false);
    expect(countedByParent(s, ["2026-12"]).has("a")).toBe(true);
  });

  it("reads each month once however often it is named", () => {
    const list = [at("a", -2_500), at("nov", -1_000, { date: "2026-11-20" })];
    const amounts = countedByParent(snap(list), ["2026-12", "2026-11", "2026-12"]);
    expect(amounts.get("a")).toBe(-2_500);
    expect(amounts.get("nov")).toBe(-1_000);
  });
});
