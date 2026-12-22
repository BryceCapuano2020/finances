import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { dueBills } from "../budget/calendar.ts";
import { addDays, monthOf } from "../dates.ts";
import type { Category, Snapshot } from "../domain.ts";
import { type Cadence, dueDates, settle } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billView } from "./bill.ts";
import { billCard } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const TODAY = "2030-12-20";
const MONTHS = ["2030-08", "2030-09", "2030-10", "2030-11", "2030-12"];
const IDS = ["power", "rent", "water", "food"] as const;
const VARIABILITY = ["fixed", "fixed", "non_monthly", "flexible"] as const;
const CATEGORIES = IDS.map(
  (id, i): Category => ({
    id,
    name: id,
    group: "Home",
    kind: "expense",
    variability: VARIABILITY[i] ?? "flexible",
    rollover: false,
    emoji: "",
    disabled: false,
  }),
);

const money = (min: number, max: number) => fc.integer({ min, max });

const household = fc
  .record({
    bills: fc.array(
      fc.record({
        categoryId: fc.constantFrom(...IDS),
        cents: money(1_000, 90_000),
        day: fc.integer({ min: 1, max: 28 }),
        late: fc.array(money(-7, 20), { minLength: 4, maxLength: 4 }),
        percent: fc.array(fc.constantFrom(10, 50, 100), { minLength: 4, maxLength: 4 }),
      }),
      { minLength: 1, maxLength: 4 },
    ),
    lines: fc.array(money(0, 200_000), { minLength: 4, maxLength: 4 }),
    spending: fc.array(
      fc.record({
        month: fc.constantFrom(...MONTHS),
        categoryId: fc.constantFrom(...IDS, null),
        cents: money(100, 900),
      }),
      { maxLength: 6 },
    ),
  })
  .map(({ bills, lines, spending }): Snapshot => {
    const schedule = bills.map((b, i) =>
      entry({
        id: `e${i}`,
        name: `Payee ${"abcd"[i]}`,
        amountCents: -b.cents,
        anchor: `2030-09-${String(b.day).padStart(2, "0")}`,
        categoryId: b.categoryId,
        cadence: monthly(b.day),
      }),
    );
    const paid = schedule.flatMap((e, i) =>
      dueDates(e, "2030-09-01", "2030-12-31").flatMap((due, n) => {
        const date = addDays(due, bills[i]?.late[n] ?? 0);
        return date > TODAY
          ? []
          : [
              row(date, Math.round((e.amountCents * (bills[i]?.percent[n] ?? 100)) / 100), e.name, {
                id: `p${i}-${n}`,
                categoryId: e.categoryId,
              }),
            ];
      }),
    );
    const other = spending.map((s, i) =>
      row(`${s.month}-15`, -s.cents, `Shop ${"abcdef"[i]}`, {
        id: `s${i}`,
        categoryId: s.categoryId,
      }),
    );
    return {
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions: [...paid, ...other].filter((t) => t.date <= TODAY),
      budget: MONTHS.flatMap((month) =>
        IDS.map((categoryId, i) => ({
          month,
          categoryId,
          plannedCents: lines[i] ?? 0,
          rolloverCents: 0,
        })),
      ),
      recurring: [],
      schedule,
      rules: [],
      holdings: [],
    };
  });

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

const settledIn = (snapshot: Snapshot) =>
  settle(snapshot.schedule ?? [], snapshot.transactions, "2030-01-01", "2031-01-31", TODAY).flatMap(
    (d) => d.payments.map((p) => ({ ...p, dueOn: d.dueOn })),
  );

describe("bills paid early or late", { timeout: 60_000 }, () => {
  it.each([false, true])("leave every month adding up (whole %s)", (whole) => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const settled = whole ? [] : settledIn(snapshot);
        for (const month of MONTHS) {
          const options = { whole, today: TODAY, showUnused: false };
          const { sections, top } = planView(snapshot, month, options);
          const view = billsView(snapshot, month, TODAY, { whole });
          const card = billCard(
            sections.find((s) => s.key === "fixed"),
            view,
          );
          expect(sum(card.rows.map((r) => r.amountCents))).toBe(card.totalCents);
          expect(sum(card.rows.map((r) => r.paidCents))).toBe(card.paidCents);
          expect(new Set(card.rows.map((r) => r.key)).size).toBe(card.rows.length);
          for (const s of sections)
            expect(sum(s.rows.map((r) => r.spentCents)) + (s.unlisted?.spentCents ?? 0)).toBe(
              s.spentCents,
            );
          expect(sum(sections.map((s) => s.spentCents))).toBe(top.spentCents);
          const charges = snapshot.transactions.filter((t) => monthOf(t.date) === month);
          if (whole) continue;
          if (month >= "2030-09") {
            const unpaid = planView({ ...snapshot, transactions: [] }, month, options);
            expect(top.plannedCents).toBe(unpaid.top.plannedCents);
          }
          expect(top.spentCents).toBe(0 - sum(charges.map((t) => t.amountCents)));
          const monthOfCharge = new Map(charges.map((t) => [t.id, monthOf(t.date)]));
          const elsewhere = settled.filter(
            (p) => monthOfCharge.has(p.transactionId) && monthOf(p.dueOn) !== month,
          );
          const carried = view.rows.filter((r) => r.carried);
          expect(sum(carried.map((r) => r.coveredCents))).toBe(
            0 - sum(elsewhere.map((p) => p.cents)),
          );
          for (const r of carried) {
            const own = billsView(snapshot, monthOf(r.dueDate), TODAY, { whole }).rows.find(
              (other) => !other.carried && other.id === r.id,
            );
            expect(r.status).toBe(own?.status);
          }
          const paying = new Set(settled.map((p) => p.transactionId));
          for (const id of ["water", "food"]) {
            const loose = charges.filter((t) => t.categoryId === id && !paying.has(t.id));
            const found = sections.flatMap((s) => s.rows).find((r) => r.id === id);
            expect(found?.spentCents ?? 0).toBe(0 - sum(loose.map((t) => t.amountCents)));
          }
        }
      }),
      { numRuns: 500 },
    );
  });

  const water = (categoryId: string): Snapshot => ({
    asOf: TODAY,
    accounts: [],
    categories: CATEGORIES,
    transactions: [row("2030-12-17", -10_000, "Water Co", { id: "late", categoryId })],
    budget: ["2030-11", "2030-12"].map((month) => ({
      month,
      categoryId,
      plannedCents: 10_000,
      rolloverCents: 0,
    })),
    recurring: [],
    schedule: [
      entry({
        name: "Water Co",
        amountCents: -10_000,
        anchor: "2030-11-30",
        categoryId,
        cadence: monthly(30),
      }),
    ],
    rules: [],
    holdings: [],
  });

  it.each(["power", "water"])("show a %s charge for last month's bill in both months", (id) => {
    const rows = (month: string) => {
      const options = { whole: false, today: TODAY, showUnused: false };
      const { sections, top } = planView(water(id), month, options);
      const view = billsView(water(id), month, TODAY, { whole: false });
      const card = billCard(
        sections.find((s) => s.key === "fixed"),
        view,
      );
      return {
        card: card.rows.map((r) => [r.bill?.dueDate, r.amountCents, r.paidCents]),
        spent: top.spentCents,
        planned: top.plannedCents,
      };
    };
    expect(rows("2030-11")).toEqual({
      card: [["2030-11-30", 10_000, 10_000]],
      spent: 0,
      planned: 10_000,
    });
    expect(rows("2030-12")).toEqual({
      card: [
        ["2030-11-30", 10_000, 10_000],
        ["2030-12-30", 10_000, 0],
      ],
      spent: 10_000,
      planned: 10_000,
    });
  });

  it("keeps a missed month's bill, unpaid and no longer owed, once a later date is paid", () => {
    const missed = flow("2030-12-17", 13_700, "power");
    const snapshot = {
      ...missed,
      schedule: (missed.schedule ?? []).map((e) => ({
        ...e,
        amountCents: -13_700,
        anchor: "2030-10-15",
        cadence: monthly(15),
      })),
    };
    const unpaid = billsView({ ...snapshot, transactions: [] }, "2030-10", TODAY, { whole: false });
    const view = billsView(snapshot, "2030-10", TODAY, { whole: false });
    expect(view.rows.map((r) => [r.dueDate, r.status, r.totalCents, r.owedCents])).toEqual([
      ["2030-10-15", "upcoming", 13_700, 0],
    ]);
    expect([unpaid.rows[0]?.status, view.leftCents]).toEqual(["late", 0]);
    expect(billView(snapshot, "2030-10", TODAY, "power")).toMatchObject({ cleared: true });
  });

  const shorted = (cadence: Cadence, anchor: string, later: string): Snapshot => ({
    ...water("power"),
    transactions: [
      row(anchor, -4_100, "Water Co", { id: "part", categoryId: "power" }),
      row(later, -13_700, "Water Co", { id: "full", categoryId: "power" }),
    ],
    schedule: [
      entry({ name: "Water Co", amountCents: -13_700, anchor, cadence, categoryId: "power" }),
    ],
  });

  it("owes nothing more on a part paid month once a later date is paid", () => {
    const snapshot = shorted(monthly(15), "2030-10-15", "2030-11-15");
    const view = billsView(snapshot, "2030-10", TODAY, { whole: false });
    expect(view.rows.map((r) => [r.status, r.totalCents, r.coveredCents, r.owedCents])).toEqual([
      ["upcoming", 13_700, 4_100, 0],
    ]);
    expect(view.leftCents).toBe(0);
    const { sections } = planView(snapshot, "2030-10", { whole: false, today: TODAY });
    const card = billCard(
      sections.find((s) => s.key === "fixed"),
      view,
    );
    const bills = card.rows.filter((r) => r.kind === "bill");
    expect(bills.map((r) => r.edit)).toEqual([null]);
    expect(billView(snapshot, "2030-10", TODAY, "power", { whole: false })).toMatchObject({
      cleared: true,
      status: "upcoming",
      shownCents: 13_700,
    });
  });

  it("leaves a part paid date that a later one cleared off the calendar", () => {
    const snapshot = shorted({ every: "week", interval: 2 }, "2030-12-02", "2030-12-16");
    expect(dueBills(snapshot, TODAY, "2030-12-31").map((b) => b.date)).toEqual(["2030-12-30"]);
    const view = billsView(snapshot, "2030-12", TODAY, { whole: false });
    expect([view.rows[0]?.dueDate, view.leftCents]).toEqual(["2030-12-30", 13_700]);
  });

  const flow = (date: string, cents: number, categoryId: string) => ({
    ...water(categoryId),
    transactions: [row(date, -cents, "Water Co", { id: "one", categoryId })],
  });
  const seen = (snapshot: Snapshot, month: string) => {
    const view = billsView(snapshot, month, TODAY, { whole: false });
    const { top } = planView(snapshot, month, { whole: false, today: TODAY });
    return {
      rows: view.rows.map((r) => [r.dueDate, r.paid, r.coveredCents]),
      spent: top.spentCents,
    };
  };

  it.each(["power", "water"])("list an early %s charge in the month it was made", (id) => {
    const early = flow("2030-11-26", 13_700, id);
    const dated = {
      ...early,
      schedule: (early.schedule ?? []).map((e) => ({
        ...e,
        anchor: "2030-12-03",
        cadence: monthly(3),
      })),
    };
    expect(seen(dated, "2030-11")).toEqual({ rows: [["2030-12-03", true, 13_700]], spent: 13_700 });
    expect(seen(dated, "2030-12")).toEqual({ rows: [["2030-12-03", true, 13_700]], spent: 0 });
  });

  it.each(["power", "water"])("leave a part paid late %s bill unpaid in both months", (id) => {
    const part = flow("2030-12-17", 1_300, id);
    expect(seen(part, "2030-11").rows).toEqual([["2030-11-30", false, 1_300]]);
    expect(seen(part, "2030-12").rows).toContainEqual(["2030-11-30", false, 1_300]);
  });
});
