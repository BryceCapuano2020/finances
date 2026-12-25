import { describe, expect, it } from "vitest";
import { monthSpendByCategory } from "../budget/older.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { historyStart, windowed } from "../index.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { planView } from "./plan.ts";

const TODAY = "2031-07-28";
const IDS = ["food", "fun", "trip", "rent"];

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
};

const months = Array.from({ length: 24 }, (_, i) => {
  const at = new Date(Date.UTC(2029, 7 + i, 1));
  return at.toISOString().slice(0, 7);
});

const bill = (categoryId: string) =>
  ({
    id: "box",
    kind: "bill",
    name: "Lantern Box",
    payees: ["Lantern Box"],
    categoryId,
    accountId: "a1",
    amountCents: -3000,
    amountVaries: false,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: 5 },
    anchor: "2029-01-05",
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  }) as unknown as ScheduleEntry;

type Bills = "none" | "loaded" | "all";

const household = (seed: number, bills: Bills): Snapshot => {
  const r = rng(seed + 5);
  const billed = IDS[r(IDS.length)] ?? "food";
  const rows: Transaction[] = months.flatMap((month) => {
    const loaded = month >= historyStart(TODAY).slice(0, 7);
    const shops = Array.from({ length: r(4) }, (_, k) =>
      tx({
        id: `s${month}-${k}`,
        date: `${month}-${10 + k}`,
        amountCents: (r(6) === 0 ? 100 : -100) * (1 + r(20)),
        merchant: `Shop ${k}`,
        categoryId: [...IDS, null][r(IDS.length + 1)] ?? null,
      }),
    );
    const paid =
      r(5) !== 0 && (bills === "all" || (bills === "loaded" && loaded))
        ? [
            tx({
              id: `b${month}`,
              date: `${month}-05`,
              amountCents: -3000,
              merchant: "Lantern Box",
              categoryId: billed,
            }),
          ]
        : [];
    return [...shops, ...paid];
  });
  return {
    ...withSnapshot({
      asOf: TODAY,
      categories: [
        category({ id: "food", variability: "flexible" }),
        category({ id: "fun", variability: "flexible" }),
        category({ id: "trip", variability: "non_monthly" }),
        category({ id: "rent", variability: "fixed" }),
      ],
      transactions: rows,
    }),
    schedule: [bill(billed)],
  };
};

describe("an older month's spending in the plan", () => {
  const cases = (["none", "loaded", "all"] as const).flatMap((bills) =>
    [true, false].map((whole) => ({ bills, whole })),
  );

  it.each(cases)(
    "equals full history, bills: $bills, whole dollars: $whole",
    ({ bills, whole }) => {
      for (let seed = 1; seed <= 60; seed++) {
        const full = household(seed, bills);
        const loaded: Snapshot = JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
        for (const month of months.filter((m) => `${m}-01` < historyStart(TODAY))) {
          const read = (s: Snapshot) => {
            const plan = planView(s, month, { today: TODAY, whole });
            const rows = plan.sections.flatMap((x) =>
              x.rows.map((row) => [row.id, row.spentCents]),
            );
            return { rows: rows.sort(), top: plan.top.spentCents };
          };
          const pages = [...monthSpendByCategory(full, month, true).values()].reduce(
            (sum, cents) => sum + cents,
            0,
          );
          const shown = read(loaded);
          if (bills !== "all") expect([seed, month, shown]).toEqual([seed, month, read(full)]);
          else
            for (const [id, cents] of shown.rows)
              expect([seed, month, id, cents]).toEqual([
                seed,
                month,
                id,
                monthSpendByCategory(full, month, true).get(
                  id === "uncategorized" ? "" : String(id),
                ) ?? 0,
              ]);
          expect(Math.abs(shown.top - pages)).toBeLessThanOrEqual(whole ? 200 : 0);
        }
      }
    },
  );
});
