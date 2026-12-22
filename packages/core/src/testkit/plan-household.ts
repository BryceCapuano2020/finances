import fc from "fast-check";
import type { Category, Snapshot } from "../domain.ts";
import { dueDates } from "../schedule/index.ts";
import { entry, row } from "./schedule.ts";

export const TODAY = "2030-03-30";
export const MONTH = "2030-03";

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

export const IDS = ["fixedA", "fixedB", "yearly", "flex"] as const;
export const CATEGORIES = [
  category("fixedA", "fixed"),
  category("fixedB", "fixed"),
  category("yearly", "non_monthly"),
  category("flex", "flexible"),
];

export const money = (min: number, max: number) => fc.integer({ min, max });

const bill = fc.record({
  categoryId: fc.constantFrom(...IDS, "gone"),
  cents: money(1_000, 90_000),
  day: fc.integer({ min: 1, max: 28 }),
  paid: fc.constantFrom(0, 0.1, 0.5, 0.9, 1, 1.5),
});

const line = fc.record({
  planned: fc.oneof(fc.constant(0), money(1, 200_000)),
  rollover: fc.oneof(fc.constant(0), money(-50_000, 50_000)),
});

export const household = fc
  .record({
    bills: fc.array(bill, { maxLength: 5 }),
    lines: fc.array(line, { minLength: IDS.length, maxLength: IDS.length }),
    spending: fc.array(
      fc.record({ categoryId: fc.constantFrom(...IDS, null), cents: money(-5_000, 40_000) }),
      {
        maxLength: 6,
      },
    ),
  })
  .map(({ bills, lines, spending }) => {
    const entries = bills.map((b, i) =>
      entry({
        id: `e${i}`,
        name: `Payee ${"abcde"[i]}`,
        amountCents: -b.cents,
        anchor: `2030-03-${String(b.day).padStart(2, "0")}`,
        categoryId: b.categoryId,
        cadence: { every: "month", interval: 1, day: b.day },
      }),
    );
    const paid = entries.flatMap((e, i) =>
      dueDates(e, `${MONTH}-01`, `${MONTH}-28`).map((date) =>
        row(date, -Math.round((bills[i]?.cents ?? 0) * (bills[i]?.paid ?? 0)), e.name, {
          categoryId: e.categoryId,
        }),
      ),
    );
    const other = spending.map((s, i) =>
      row(`${MONTH}-15`, -s.cents, `Shop ${"abcdef"[i]}`, { categoryId: s.categoryId }),
    );
    const snapshot: Snapshot = {
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions: [...paid, ...other].filter((t) => t.amountCents !== 0),
      budget: IDS.map((categoryId, i) => ({
        month: MONTH,
        categoryId,
        plannedCents: lines[i]?.planned ?? 0,
        rolloverCents: lines[i]?.rollover ?? 0,
      })).filter((l) => l.plannedCents !== 0 || l.rolloverCents !== 0),
      recurring: [],
      schedule: entries,
      rules: [],
      holdings: [],
    };
    return snapshot;
  })
  .filter((s) => s.budget.length > 0);
