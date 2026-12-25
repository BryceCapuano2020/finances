import { describe, expect, it } from "vitest";
import { categoryPace } from "../budget/category-view.ts";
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

const household = (seed: number, paidNow: boolean): Snapshot => {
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
        categoryId: IDS[r(IDS.length)] ?? "food",
      }),
    );
    const paid =
      r(5) !== 0 && (!loaded || paidNow)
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
  it.each([true, false])(
    "equals full history and the category pages (bill paid in a loaded month: %s)",
    (paidNow) => {
      for (let seed = 1; seed <= 150; seed++) {
        const full = household(seed, paidNow);
        const loaded: Snapshot = JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
        for (const month of months.filter((m) => `${m}-01` < historyStart(TODAY))) {
          const top = (s: Snapshot) => planView(s, month, { today: TODAY }).top.spentCents;
          const pages = IDS.reduce(
            (sum, id) => sum + categoryPace(full, id, month, TODAY).spentCents,
            0,
          );
          expect([seed, month, top(loaded), top(full)]).toEqual([seed, month, pages, pages]);
        }
      }
    },
  );
});
