import { describe, expect, it } from "vitest";
import { categoryPace } from "../budget/category-view.ts";
import type { Snapshot, SplitLine, Transaction } from "../domain.ts";
import { historyStart, windowed } from "../index.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { planView } from "./plan.ts";

const TODAY = "2031-07-28";
const MONTHS = ["2030-02", "2030-11", "2031-06", "2031-07"];
const IDS = ["food", "fun", "trip", "rent"];
const BILL = 3000;

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
};

const categories = [
  category({ id: "food", variability: "flexible" }),
  category({ id: "fun", variability: "flexible" }),
  category({ id: "trip", variability: "non_monthly" }),
  category({ id: "rent", variability: "fixed" }),
];

const bill = {
  id: "box",
  kind: "bill",
  name: "Lantern Box",
  payees: ["Lantern Box"],
  categoryId: "food",
  accountId: "a1",
  amountCents: -BILL,
  amountVaries: false,
  amountFrom: null,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2029-01-05",
  endsOn: null,
  state: "confirmed",
  strength: null,
  dismissedEdits: [],
} as unknown as ScheduleEntry;

const payment = (month: string, parent: string, splits: SplitLine[]): Transaction =>
  tx({
    id: `bill-${month}`,
    date: `${month}-05`,
    amountCents: splits.reduce((sum, s) => sum + s.amountCents, 0),
    merchant: "Lantern Box",
    categoryId: parent,
    splits,
  });

const household = (seed: number): Snapshot => {
  const r = rng(seed + 11);
  const rows = MONTHS.flatMap((month) => {
    const first = 500 + 100 * r(21);
    const ids = [...IDS].sort(() => r(3) - 1).slice(0, 2);
    return [
      payment(month, IDS[r(IDS.length)] ?? "food", [
        { categoryId: ids[0] ?? "food", amountCents: -first },
        { categoryId: ids[1] ?? "fun", amountCents: first - BILL },
      ]),
      tx({ id: `shop-${month}`, date: `${month}-12`, amountCents: -5000, categoryId: "fun" }),
    ];
  });
  return { ...withSnapshot({ asOf: TODAY, categories, transactions: rows }), schedule: [bill] };
};

const spentIn = (s: Snapshot, month: string) => {
  const plan = planView(s, month, { today: TODAY });
  const rows = plan.sections.flatMap((section) => section.rows);
  return {
    top: plan.top.spentCents,
    row: (id: string) => rows.find((row) => row.id === id)?.spentCents ?? 0,
  };
};

const pages = (s: Snapshot, month: string) =>
  IDS.reduce((sum, id) => sum + categoryPace(s, id, month, TODAY).spentCents, 0);

describe("a split bill payment", () => {
  const paid = (parent: string, parts: [string, number][]): Snapshot => ({
    ...household(1),
    transactions: [
      payment(
        "2031-07",
        parent,
        parts.map(([categoryId, cents]) => ({ categoryId, amountCents: -cents })),
      ),
    ],
  });

  it("counts once when neither part is in the parent's category", () => {
    const plan = spentIn(
      paid("food", [
        ["fun", 2500],
        ["trip", 500],
      ]),
      "2031-07",
    );
    expect([plan.top, plan.row("fun"), plan.row("trip")]).toEqual([3000, 0, 0]);
  });

  it("takes the whole charge as the bill's, a part in its category or not", () => {
    const snapshot = paid("food", [
      ["fun", 1000],
      ["food", 3000],
    ]);
    const plan = spentIn(snapshot, "2031-07");
    expect([plan.top, plan.row("fun"), plan.row("food")]).toEqual([4000, 0, 0]);
  });

  const andOne = (snapshot: Snapshot, categoryId: string): Snapshot => ({
    ...snapshot,
    transactions: [
      ...snapshot.transactions,
      tx({ id: "one", date: "2031-07-12", amountCents: -100, categoryId }),
    ],
  });
  const outOfSight = (extra: Partial<Snapshot>, gym: Partial<Snapshot["categories"][number]>) => ({
    ...paid("food", [
      ["gym", 2500],
      ["fun", 500],
    ]),
    categories: [...categories, category({ id: "gym", variability: "flexible", ...gym })],
    ...extra,
  });

  it("counts once when a part is in a hidden category", () => {
    expect(spentIn(andOne(outOfSight({}, { disabled: true }), "gym"), "2031-07").top).toBe(3100);
  });

  it("counts once when a part is in a turned off category", () => {
    const off = { budgetSettings: { offCategoryIds: ["gym"] } } as unknown as Partial<Snapshot>;
    expect(spentIn(andOne(outOfSight(off, {}), "gym"), "2031-07").top).toBe(3100);
  });

  it("counts once when a part's category is gone", () => {
    const gone = paid("food", [
      ["ghost", 2500],
      ["fun", 500],
    ]);
    expect(spentIn(andOne(gone, "ghost"), "2031-07").top).toBe(3100);
  });

  it("keeps an unknown payment of another month from doubling this one", () => {
    const lost = payment("2031-07", "ghost", [{ categoryId: "ghost", amountCents: -BILL }]);
    const before = payment("2031-06", "food", [{ categoryId: "food", amountCents: -BILL }]);
    const snapshot = { ...household(1), transactions: [before, lost] };
    expect(spentIn(andOne(snapshot, "ghost"), "2031-07").top).toBe(3100);
  });

  it("agrees with the category pages in loaded and older months", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const full = household(seed);
      const loaded: Snapshot = JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
      for (const month of MONTHS) {
        expect([seed, month, spentIn(full, month).top]).toEqual([seed, month, pages(full, month)]);
        expect([seed, month, spentIn(loaded, month).top]).toEqual([
          seed,
          month,
          pages(full, month),
        ]);
      }
    }
  });
});
