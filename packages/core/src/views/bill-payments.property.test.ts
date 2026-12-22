import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Category, Snapshot } from "../domain.ts";
import { dueDates, settle } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billCard } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const TODAY = "2030-03-30";
const MONTH = "2030-03";
const IDS = ["fixedA", "fixedB", "yearly", "food"] as const;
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

interface Bill {
  categoryId: string;
  cents: number;
  day: number;
  paid: number;
}

const home = (
  bills: Bill[],
  lines: number[],
  payments: number[],
  spending: { categoryId: string | null; cents: number }[] = [],
): Snapshot => {
  const entries = bills.map((b, i) =>
    entry({
      id: `e${i}`,
      name: `Payee ${"abcde"[i]}`,
      amountCents: -b.cents,
      anchor: `2030-03-${String(b.day).padStart(2, "0")}`,
      categoryId: b.categoryId,
      cadence: monthly(b.day),
    }),
  );
  const paid = entries.flatMap((e, i) =>
    (payments[i] ?? 0) === 0
      ? []
      : dueDates(e, `${MONTH}-01`, `${MONTH}-28`).map((date) =>
          row(date, -(payments[i] ?? 0), e.name, {
            id: `paid-${i}`,
            categoryId: e.categoryId,
          }),
        ),
  );
  const other = spending.map((s, i) =>
    row(`${MONTH}-15`, -s.cents, `Shop ${"abcdef"[i]}`, { categoryId: s.categoryId }),
  );
  return {
    asOf: TODAY,
    accounts: [],
    categories: CATEGORIES,
    transactions: [...paid, ...other],
    budget: IDS.map((categoryId, i) => ({
      month: MONTH,
      categoryId,
      plannedCents: lines[i] ?? 0,
      rolloverCents: 0,
    })).filter((l) => l.plannedCents !== 0),
    recurring: [],
    schedule: entries,
    rules: [],
    holdings: [],
  };
};

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

const read = (snapshot: Snapshot, whole: boolean) => {
  const view = planView(snapshot, MONTH, { whole, today: TODAY, showUnused: false });
  const fixed = view.sections.find((s) => s.key === "fixed");
  const card = billCard(fixed, billsView(snapshot, MONTH, TODAY, { whole }));
  const planned = Object.fromEntries(view.sections.map((s) => [s.key, s.plannedCents]));
  return { view, fixed, card, planned: { ...planned, total: view.top.plannedCents } };
};

const settledBy = (snapshot: Snapshot) =>
  settle(snapshot.schedule ?? [], snapshot.transactions, `${MONTH}-01`, `${MONTH}-31`, TODAY).map(
    (d) => [d.entryId, d.status, d.payments.map((p) => p.transactionId)],
  );

const overLessUnused = (snapshot: Snapshot, bills: Bill[], payments: number[]) => {
  const ids = [...new Set(bills.map((b) => b.categoryId))];
  return sum(
    ids.map((id) => {
      const mine = bills.map((b, i) => ({ ...b, i })).filter((b) => b.categoryId === id);
      const expected = sum(mine.map((b) => b.cents));
      const line = snapshot.budget.find((l) => l.categoryId === id)?.plannedCents ?? 0;
      const counted = sum(mine.map((b) => payments[b.i] || b.cents));
      const room = id.startsWith("fixed") ? line : Math.min(Math.max(expected, counted), line);
      return counted - Math.max(expected, room);
    }),
  );
};

const money = (min: number, max: number) => fc.integer({ min, max });

const household = fc.record({
  bills: fc.array(
    fc.record({
      categoryId: fc.constantFrom(...IDS, "gone"),
      cents: money(1_000, 90_000),
      day: fc.integer({ min: 1, max: 28 }),
      paid: money(80, 125),
    }),
    { minLength: 1, maxLength: 5 },
  ),
  lines: fc
    .array(fc.oneof(fc.constant(0), money(1, 200_000)), { minLength: 4, maxLength: 4 })
    .filter((lines) => lines.some((l) => l > 0)),
  other: fc.array(money(80, 125), { minLength: 5, maxLength: 5 }),
  spending: fc.array(
    fc.record({ categoryId: fc.constantFrom(...IDS, null), cents: money(100, 40_000) }),
    { maxLength: 4 },
  ),
});

describe("a payment against the plan", { timeout: 60_000 }, () => {
  it.each([false, true])("never moves Planned (whole %s)", (whole) => {
    fc.assert(
      fc.property(household, ({ bills, lines, other, spending }) => {
        const at = (percent: number[]) =>
          bills.map((b, i) => Math.round((b.cents * (percent[i] ?? 100)) / 100));
        const [first, second] = [at(bills.map((b) => b.paid)), at(other)];
        const before = home(bills, lines, first, spending);
        const after = home(bills, lines, second, spending);
        fc.pre(JSON.stringify(settledBy(before)) === JSON.stringify(settledBy(after)));
        fc.pre(settledBy(before).every(([, status]) => status === "paid"));
        const [was, is] = [read(before, whole), read(after, whole)];
        expect(is.planned.total).toBe(was.planned.total);
        const fell = was.view.top.leftCents - is.view.top.leftCents;
        expect(fell).toBe(is.view.top.spentCents - was.view.top.spentCents);
        if (!whole) expect(fell).toBe(sum(second) - sum(first));
        for (const [snapshot, payments, { card, fixed }] of [
          [before, first, was],
          [after, second, is],
        ] as const) {
          expect(sum(card.rows.map((r) => r.amountCents))).toBe(card.totalCents);
          expect(sum(card.rows.map((r) => r.paidCents))).toBe(card.paidCents);
          for (const r of card.rows) {
            expect(r.paidCents).toBeGreaterThanOrEqual(0);
            expect(r.paidCents).toBeLessThanOrEqual(r.amountCents);
          }
          const late = card.rows.filter((r) => r.bill?.carried).map((r) => r.amountCents);
          const above = card.totalCents - (fixed?.plannedCents ?? 0) - sum(late);
          const over = overLessUnused(snapshot, bills, payments);
          if (!whole) expect(above).toBe(over);
          else expect(Math.abs(above - over)).toBeLessThan(200 * bills.length);
        }
      }),
      { numRuns: 600 },
    );
  });

  it.each([
    { category: "fixedA", paid: 9_000, left: 51_000, rows: [9_000] },
    { category: "fixedA", paid: 12_000, left: 48_000, rows: [12_000] },
    { category: "yearly", paid: 9_000, left: 51_000, rows: [9_000] },
    { category: "yearly", paid: 12_000, left: 48_000, rows: [12_000] },
  ])("keeps Planned at 600 for a $category bill paid $paid", ({ category, paid, left, rows }) => {
    const power = { categoryId: category, cents: 10_000, day: 20, paid: 100 };
    const lines = category === "fixedA" ? [10_000, 0, 0, 50_000] : [0, 0, 10_000, 50_000];
    const { view, card } = read(home([power], lines, [paid]), false);
    expect([view.top.plannedCents, view.top.leftCents]).toEqual([60_000, left]);
    expect(card.rows.map((r) => r.amountCents)).toEqual(rows);
    expect(card.totalCents).toBe(sum(rows));
  });
});
