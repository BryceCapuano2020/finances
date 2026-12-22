import { describe, expect, it } from "vitest";

import { category, line, tx } from "../insights/testkit.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { HALF_YEAR, ledger, spend } from "./fixtures.ts";
import { budgetFor } from "./for-month.ts";
import { breakdownView, flexBudget, heroFigures } from "./hero.ts";

const usualPace = (snapshot: Parameters<typeof comparePeriod>[0], day: string) =>
  comparePeriod(snapshot, periodOf("month", day), day, "usual");

const history = [
  ...HALF_YEAR.map((m) => spend(`d-${m}`, `${m}-10`, 31000, "dining")),
  ...HALF_YEAR.map((m) => spend(`r-${m}`, `${m}-01`, 100000, "rent")),
];

describe("heroFigures", () => {
  const snapshot = ledger({
    asOf: "2026-12-10",
    budget: [
      line({ categoryId: "dining", plannedCents: 40000 }),
      line({ categoryId: "rent", plannedCents: 100000 }),
    ],
    transactions: [
      ...history,
      spend("d", "2026-12-05", 20000, "dining"),
      spend("t", "2026-12-06", 70000, "moves"),
    ],
  });

  it("spends only what the pace counts and measures against the usual curve", () => {
    const hero = heroFigures(snapshot, "2026-12", "2026-12-10");
    const pace = usualPace(snapshot, "2026-12-10");
    expect(hero.spentCents).toBe(20000);
    expect(hero.spentCents).toBe(pace.current.at(-1));
    expect(hero.usualToDateCents).toBe(pace.reference[10]);
    expect(hero.usualTotalCents).toBe(pace.reference.at(-1));
    expect(hero.deltaCents).toBe(hero.spentCents - hero.usualToDateCents);
  });

  it("derives the figures once per snapshot, month and day, however many views ask", () => {
    let reads = 0;
    const counted = Object.defineProperty({ ...snapshot }, "transactions", {
      get: () => {
        reads += 1;
        return snapshot.transactions;
      },
    });
    const first = heroFigures(counted, "2026-12", "2026-12-10");
    const work = reads;
    expect(work).toBeGreaterThan(0);
    expect(heroFigures(counted, "2026-12", "2026-12-10")).toBe(first);
    expect(reads).toBe(work);
    expect(heroFigures(counted, "2026-11", "2026-12-10")).not.toBe(first);
    expect(heroFigures(counted, "2026-12", "2026-12-09")).not.toBe(first);
  });

  it("counts days left with today as not left", () => {
    expect(heroFigures(snapshot, "2026-12", "2026-12-10").daysLeft).toBe(21);
    expect(heroFigures(snapshot, "2026-12", "2026-12-31").daysLeft).toBe(0);
    expect(heroFigures(snapshot, "2026-11", "2026-12-10").daysLeft).toBe(0);
  });

  it("sums planned plus rollover minus spent for flex categories and goes negative when over", () => {
    expect(heroFigures(snapshot, "2026-12", "2026-12-10").flexLeftCents).toBe(20000);
    const over = ledger({
      ...snapshot,
      categories: [...snapshot.categories, category({ id: "fun", variability: "flexible" })],
      budget: [...snapshot.budget, line({ categoryId: "fun", plannedCents: 10000 })],
      transactions: [...snapshot.transactions, spend("f", "2026-12-02", 35000, "fun")],
    });
    expect(heroFigures(over, "2026-12", "2026-12-10").flexLeftCents).toBe(-5000);
  });

  it("reports the flexible plan including rollover, so Plan left is plan minus spent", () => {
    const hero = heroFigures(snapshot, "2026-12", "2026-12-10");
    expect(hero.flexPlanCents).toBe(40000);
    expect(hero.flexPlanCents - hero.spentCents).toBe(hero.flexLeftCents);
    expect(heroFigures(ledger({}), "2026-12", "2026-12-10").flexPlanCents).toBe(0);
  });

  it.each([
    { name: "no uncategorized spend", extra: 0, left: 20000 },
    { name: "uncategorized spend counts against the plan", extra: 9800, left: 10200 },
  ])("Plan left is plan minus flexible spent: $name", ({ extra, left }) => {
    const withUncategorized = ledger({
      ...snapshot,
      transactions: [
        ...snapshot.transactions,
        ...(extra
          ? [tx({ id: "u", date: "2026-12-07", amountCents: -extra, categoryId: null })]
          : []),
      ],
    });
    const hero = heroFigures(withUncategorized, "2026-12", "2026-12-10");
    expect(hero.spentCents).toBe(20000 + extra);
    expect(hero.flexLeftCents).toBe(left);
    expect(hero.flexPlanCents - hero.spentCents).toBe(hero.flexLeftCents);
  });

  it("projects spent plus the usual curve still to come, not a straight line", () => {
    const early = heroFigures(snapshot, "2026-12", "2026-12-08");
    expect(early.usualToDateCents).toBe(100000);
    expect(early.projectedCents).toBe(20000 + 31000);
    const late = heroFigures(snapshot, "2026-12", "2026-12-10");
    expect(late.projectedCents).toBe(20000);
  });

  it("counts fixed bills in every pace figure", () => {
    const withRent = ledger({
      ...snapshot,
      transactions: [...snapshot.transactions, spend("rent", "2026-12-01", 100000, "rent")],
    });
    const hero = heroFigures(withRent, "2026-12", "2026-12-08");
    expect(hero.spentCents).toBe(120000);
    expect(hero.usualTotalCents).toBe(131000);
    expect(hero.projectedCents).toBe(151000);
    expect(hero.breakdown.map((b) => b.categoryId)).toEqual(["rent", "dining"]);
  });

  it("uses the usual total and the real spend for a past month", () => {
    const hero = heroFigures(snapshot, "2026-11", "2026-12-10");
    expect(hero.usualToDateCents).toBe(hero.usualTotalCents);
    expect(hero.projectedCents).toBe(hero.spentCents);
  });
});

describe("heroFigures breakdown", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const categories = ids.map((id) => category({ id, group: `group-${id}` }));

  it("lists the rows behind the Uncategorized slice", () => {
    const transactions = [
      tx({ id: "u1", date: "2026-12-02", amountCents: -4000, categoryId: null }),
      tx({ id: "u2", date: "2026-12-03", amountCents: 1000, categoryId: null }),
      spend("t-a", "2026-12-02", 1000, "a"),
    ];
    const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
    const slice = heroFigures(snapshot, "2026-12", "2026-12-10").breakdown.find(
      (b) => b.name === "Uncategorized",
    );
    expect(slice?.cents).toBe(3000);
    expect(slice?.rows?.map((t) => t.id).sort()).toEqual(["u1", "u2"]);
  });

  it("shows the top 5 categories and groups the rest as Other", () => {
    const transactions = ids.map((id, i) => spend(`t-${id}`, "2026-12-02", (i + 1) * 1000, id));
    const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
    const { breakdown, spentCents } = heroFigures(snapshot, "2026-12", "2026-12-10");
    expect(breakdown.map((b) => b.categoryId)).toEqual(["h", "g", "f", "e", "d", null]);
    expect(breakdown.find((b) => b.categoryId === null)).toMatchObject({
      categoryId: null,
      name: "Other",
      group: "Other",
      cents: 6000,
    });
    expect(
      breakdown.find((b) => b.categoryId === null)?.inside?.map((b) => [b.categoryId, b.cents]),
    ).toEqual([
      ["c", 3000],
      ["b", 2000],
      ["a", 1000],
    ]);
    expect(breakdown.reduce((t, b) => t + b.cents, 0)).toBe(spentCents);
  });

  it("keeps Other last even when it is the largest slice", () => {
    const transactions = ids.map((id) => spend(`t-${id}`, "2026-12-02", 1000, id));
    const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
    const { breakdown } = heroFigures(snapshot, "2026-12", "2026-12-10");
    expect(breakdown.at(-1)).toMatchObject({ name: "Other", cents: 3000 });
    expect(breakdown.slice(0, -1).every((b) => b.categoryId !== null)).toBe(true);
  });

  it("lists a category whose refunds exceed its spend last inside Other, with a negative amount", () => {
    const transactions = [
      ...ids.slice(1).map((id, i) => spend(`t-${id}`, "2026-12-02", (i + 2) * 1000, id)),
      tx({ id: "refund", date: "2026-12-03", amountCents: 11000, categoryId: "a", pending: true }),
      spend("t-a", "2026-12-02", 1000, "a"),
    ];
    const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
    const other = heroFigures(snapshot, "2026-12", "2026-12-10").breakdown.find(
      (b) => b.categoryId === null,
    );
    expect(other?.inside?.at(-1)).toMatchObject({ categoryId: "a", cents: -10000 });
  });

  it("always sums exactly to spent over random months", () => {
    let seed = 7;
    const next = (n: number): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    for (let run = 0; run < 50; run += 1) {
      const transactions = Array.from({ length: next(30) }, (_, i) => {
        const sign = next(5) === 0 ? -1 : 1;
        return {
          ...spend(`t${i}`, `2026-12-${String(1 + next(9)).padStart(2, "0")}`, 0, ids[next(8)]),
          amountCents: -sign * (1 + next(50000)),
        };
      });
      const snapshot = ledger({ asOf: "2026-12-10", categories, transactions });
      const hero = heroFigures(snapshot, "2026-12", "2026-12-10");
      expect(hero.breakdown.reduce((t, b) => t + b.cents, 0)).toBe(hero.spentCents);
      expect(hero.breakdown.length).toBeLessThanOrEqual(6);
    }
  });
});

describe("countedSpending", () => {
  it("counts a pending charge", async () => {
    const { countedSpending } = await import("./spend.ts");
    const snapshot = ledger({
      asOf: "2026-12-10",
      transactions: [
        spend("a", "2026-12-05", 20000, "dining"),
        { ...spend("p", "2026-12-06", 9000, "dining"), pending: true },
      ],
    });
    expect(countedSpending(snapshot, "2026-12", true).map((t) => t.id)).toEqual(["a", "p"]);
    expect(countedSpending(snapshot, "2026-12").map((t) => t.id)).toEqual(["a"]);
  });

  it("counts a posted replacement once", async () => {
    const { countedSpending, spentCents } = await import("./spend.ts");
    const snapshot = ledger({
      asOf: "2026-12-10",
      transactions: [spend("posted", "2026-12-06", 9000, "dining")],
    });
    expect(spentCents(countedSpending(snapshot, "2026-12", true))).toBe(9000);
  });
});

describe("pending in the hero", () => {
  it("counts a pending charge in spent and in flex left", () => {
    const snapshot = ledger({
      asOf: "2026-12-10",
      budget: [line({ categoryId: "dining", plannedCents: 40000 })],
      transactions: [
        spend("a", "2026-12-05", 10000, "dining"),
        { ...spend("p", "2026-12-09", 5000, "dining"), pending: true },
      ],
    });
    expect(heroFigures(snapshot, "2026-12", "2026-12-10").spentCents).toBe(15000);
    expect(flexBudget(snapshot, "2026-12").leftCents).toBe(25000);
  });
});

describe("flexBudget", () => {
  const base = ledger({
    asOf: "2026-12-10",
    categories: [
      category({ id: "dining", variability: "flexible" }),
      category({ id: "fun", variability: "flexible" }),
    ],
    budget: [
      line({ categoryId: "dining", plannedCents: 30000 }),
      line({ categoryId: "fun", plannedCents: 10000 }),
    ],
    transactions: [
      spend("d", "2026-12-05", 20000, "dining"),
      spend("f", "2026-12-06", 25000, "fun"),
    ],
  });

  const withRollover = (rolloverCents: number) => ({
    ...base,
    categories: [
      category({ id: "dining", variability: "flexible", rollover: true }),
      category({ id: "fun", variability: "flexible" }),
    ],
    budget: [
      line({ categoryId: "dining", plannedCents: 30000, rolloverCents }),
      line({ categoryId: "fun", plannedCents: 10000 }),
    ],
  });
  it("nets an under category against an over one", () => {
    expect(flexBudget(base, "2026-12").leftCents).toBe(-5000);
  });

  it("leaves out categories turned off for the budget", () => {
    const off = {
      ...base,
      budgetSettings: {
        savingsTargetCents: 0,
        offCategoryIds: ["fun"],
        sinkingFunds: [],
      },
    };
    expect(flexBudget(off, "2026-12").leftCents).toBe(10000);
    expect(budgetFor(off, "2026-12").map((l) => l.categoryId)).toEqual(["dining"]);
  });

  it("keeps a positive rollover on the category row, not in the flexible plan", () => {
    const rolled = withRollover(7000);
    expect(flexBudget(rolled, "2026-12").planCents).toBe(40000);
    expect(flexBudget(rolled, "2026-12").leftCents).toBe(-5000);
  });

  it("keeps a negative rollover on the category row, not in the flexible plan", () => {
    const rolled = withRollover(-70000);
    expect(flexBudget(rolled, "2026-12").planCents).toBe(40000);
    expect(flexBudget(rolled, "2026-12").leftCents).toBe(-5000);
  });

  it("uses the same numbers for the used fraction", () => {
    expect(flexBudget(base, "2026-12").usedFraction).toBe(1);
    const light = { ...base, transactions: [spend("d", "2026-12-05", 10000, "dining")] };
    expect(flexBudget(light, "2026-12").usedFraction).toBeCloseTo(0.25);
    expect(flexBudget(light, "2026-12").leftCents).toBe(30000);
  });
});

describe("breakdownView for a period", () => {
  const snapshot = ledger({
    asOf: "2026-12-10",
    transactions: [
      spend("a", "2026-12-02", 20000, "dining"),
      spend("b", "2026-12-09", 5000, "dining"),
      spend("c", "2026-12-09", 100000, "rent"),
      spend("d", "2026-11-09", 7000, "dining"),
    ],
  });

  it("totals only the days of the period", () => {
    const week = breakdownView(snapshot, "2026-12-07", "2026-12-13").slices;
    expect(week.map((s) => [s.categoryId, s.cents])).toEqual([
      ["rent", 100000],
      ["dining", 5000],
    ]);
    const year = breakdownView(snapshot, "2026-01-01", "2026-12-31");
    expect(year.totalCents).toBe(132000);
  });
});
