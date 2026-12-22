import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { thirdPaycheck } from "../budget/third-paycheck.ts";
import { monthEnd } from "../dates.ts";
import type { Category, Snapshot } from "../domain.ts";
import { headlineFigures } from "../figures/headline.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import {
  beforeNextPaycheck,
  billTotals,
  dueDates,
  settle,
  unpaidCents,
} from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billView } from "./bill.ts";
import { billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";
import { calendarView } from "./spending.ts";

const TODAY = "2030-03-12";
const MONTH = "2030-03";

const category = (id: string, variability: Category["variability"]): Category => ({
  id,
  name: id,
  group: "Home",
  kind: "expense",
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});

const CATEGORIES: Category[] = [
  category("fixedA", "fixed"),
  category("fixedB", "fixed"),
  category("yearly", "non_monthly"),
  category("flex", "flexible"),
  { ...category("pay", null), group: "Income", kind: "income" },
];

const bill = fc.record({
  categoryId: fc.constantFrom("fixedA", "fixedB", "yearly", "flex"),
  dollars: fc.integer({ min: 10, max: 900 }),
  day: fc.integer({ min: 1, max: 28 }),
  interval: fc.constantFrom(1 as const, 3 as const),
  paid: fc.constantFrom("none", "part", "full"),
  state: fc.constantFrom("confirmed" as const, "suggested" as const),
});

const household = fc.array(bill, { minLength: 1, maxLength: 5 }).map((bills): Snapshot => {
  const entries = bills.map((b, i) => {
    const anchor = `2029-12-${String(b.day).padStart(2, "0")}`;
    return entry({
      id: `e${i}`,
      name: `Payee ${"abcde"[i]}`,
      amountCents: -b.dollars * 100,
      anchor,
      categoryId: b.categoryId,
      cadence: { every: "month", interval: b.interval, day: b.day },
      state: b.state,
      strength: b.state === "suggested" ? "strong" : null,
    });
  });
  const pay = entry({
    id: "p",
    name: "Employer",
    amountCents: 300_000,
    anchor: "2030-01-25",
    cadence: monthly(25),
    categoryId: "pay",
  });
  const transactions = entries.flatMap((e, i) => {
    const share = bills[i]?.paid === "full" ? 1 : bills[i]?.paid === "part" ? 0.5 : 0;
    return dueDates(e, "2029-12-01", TODAY).map((date, n, all) => {
      const current = n === all.length - 1;
      const cents = Math.round((e.amountCents * (current ? share : 1)) / 100) * 100;
      return row(date, cents, e.name, { categoryId: e.categoryId });
    });
  });
  return {
    asOf: TODAY,
    accounts: [],
    categories: CATEGORIES,
    transactions: transactions.filter((t) => t.amountCents !== 0),
    budget: [],
    recurring: [],
    schedule: [...entries, pay],
    rules: [],
    holdings: [],
  };
});

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

const truth = (snapshot: Snapshot) => {
  const dues = settle(
    snapshot.schedule ?? [],
    snapshot.transactions,
    `${MONTH}-01`,
    monthEnd(MONTH),
    TODAY,
  );
  return {
    dues,
    bills: dues.filter((d) => d.kind !== "paycheck"),
    totals: billTotals(dues, `${MONTH}-01`, monthEnd(MONTH)),
  };
};

describe("one bill reads the same on every screen", () => {
  it("shows the schedule's amount and state on the Bills card, its panel and the headline", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { bills, totals } = truth(snapshot);
        const view = billsView(snapshot, MONTH, TODAY);
        const fixed = planView(snapshot, MONTH, { today: TODAY }).sections.find(
          (s) => s.key === "fixed",
        );
        expect(billsCardFigures(fixed, view)).toEqual({
          paidCents: totals.paidCents,
          totalCents: totals.totalCents,
        });
        expect(view.leftCents).toBe(totals.leftCents);
        expect(headlineFigures(snapshot, TODAY).billsPaidCents).toBe(totals.paidCents);
        for (const due of bills) {
          const e = (snapshot.schedule ?? []).find((x) => x.id === due.entryId);
          const shared = e?.categoryId?.startsWith("fixed");
          const id = shared ? (e?.categoryId as string) : due.entryId;
          const own = shared
            ? bills.filter(
                (d) => (snapshot.schedule ?? []).find((x) => x.id === d.entryId)?.categoryId === id,
              )
            : [due];
          const shown = view.rows.find((r) => r.id === id);
          const paid = own.every((d) => d.status === "paid");
          const status = paid ? "paid" : own.some((d) => d.status === "late") ? "late" : "upcoming";
          const cents = paid ? sum(own.map((d) => d.paidCents)) : sum(own.map(unpaidCents));
          expect(shown).toMatchObject({ status, shownCents: cents });
          expect(billView(snapshot, MONTH, TODAY, id)).toMatchObject({ status, shownCents: cents });
        }
      }),
    );
  });

  it("opens every bill the calendar lists", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const listed = calendarView(snapshot, MONTH, TODAY).days.flatMap((d) =>
          d.inMonth ? d.bills : [],
        );
        for (const bill of listed)
          expect(billView(snapshot, MONTH, TODAY, bill.billId)).not.toBeNull();
      }),
    );
  });

  it("shows the same unpaid bills on the calendar, in cash flow and before the next paycheck", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { bills } = truth(snapshot);
        const owed = bills.filter((d) => d.status !== "paid");
        const calendar = calendarView(snapshot, MONTH, TODAY)
          .days.filter((d) => d.inMonth)
          .flatMap((d) => d.bills.filter((b) => !b.paid).map((b) => `${d.date} ${b.amountCents}`));
        expect(calendar.sort()).toEqual(owed.map((d) => `${d.dueOn} ${unpaidCents(d)}`).sort());
        const from = `${MONTH}-01`;
        const landed = cashFlow(snapshot, from, monthEnd(MONTH), { today: TODAY });
        const ahead = cashFlow(snapshot, from, monthEnd(MONTH), { today: TODAY, projected: true });
        expect(ahead.expenseCents - landed.expenseCents).toBe(sum(owed.map(unpaidCents)));
        const before = beforeNextPaycheck(snapshot.schedule ?? [], snapshot.transactions, TODAY);
        for (const d of before.unpaid.filter((u) => u.dueOn >= from))
          expect(owed.map((o) => `${o.entryId} ${o.dueOn} ${unpaidCents(o)}`)).toContain(
            `${d.entryId} ${d.dueOn} ${unpaidCents(d)}`,
          );
      }),
    );
  });

  it("counts a third paycheck from the stored entry", () => {
    const pay = entry({
      name: "Employer",
      amountCents: 100_000,
      anchor: "2030-03-01",
      cadence: { every: "week", interval: 2 },
    });
    const snapshot = { ...fc.sample(household, 1)[0], schedule: [pay] } as Snapshot;
    expect(thirdPaycheck(snapshot, MONTH)).toEqual({
      paydays: ["2030-03-01", "2030-03-15", "2030-03-29"],
      routeToSavingsCents: 100_000,
    });
  });
});
