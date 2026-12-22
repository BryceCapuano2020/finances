import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, monthOf } from "../dates.ts";
import type { Category, Snapshot } from "../domain.ts";
import { dueDates } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billCard } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const TODAY = "2030-12-20";
const MONTHS = ["2030-09", "2030-10", "2030-11", "2030-12"];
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
        late: fc.array(money(0, 20), { minLength: 4, maxLength: 4 }),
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
          : [row(date, e.amountCents, e.name, { id: `p${i}-${n}`, categoryId: e.categoryId })];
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

describe("bills paid late", () => {
  it.each([false, true])("leave every month adding up (whole %s)", (whole) => {
    fc.assert(
      fc.property(household, (snapshot) => {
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
          if (whole) continue;
          const charges = snapshot.transactions.filter((t) => monthOf(t.date) === month);
          expect(top.spentCents).toBe(0 - sum(charges.map((t) => t.amountCents)));
          const shown = view.rows.filter((r) => r.paid || r.coveredCents > 0);
          const carried = shown.filter((r) => r.carried);
          const billCharges = charges.filter((t) => t.id.startsWith("p"));
          const onTime = billCharges.filter((t) => {
            const [entryIndex, n] = t.id.slice(1).split("-").map(Number);
            const bill = snapshot.schedule?.[entryIndex ?? 0];
            const due = bill ? dueDates(bill, "2030-09-01", "2030-12-31")[n ?? 0] : undefined;
            return due !== undefined && monthOf(due) === month;
          });
          expect(sum(carried.map((r) => r.coveredCents))).toBe(
            0 - sum(billCharges.filter((t) => !onTime.includes(t)).map((t) => t.amountCents)),
          );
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
});
