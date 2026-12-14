import type { BudgetLine, Category, Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { budgetSections, fillEmpty, plannedTotalCents, turnedOff } from "./budget.ts";

const ALL = { off: [], showUnused: true };

const cat = (id: string, variability: Category["variability"], rollover = false): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability,
  rollover,
  emoji: "",
  disabled: false,
});
const line = (categoryId: string, plannedCents: number, rolloverCents = 0): BudgetLine => ({
  month: "2030-12",
  categoryId,
  plannedCents,
  rolloverCents,
});
const tx = (categoryId: string, date: string, amountCents: number): Transaction => ({
  id: `${categoryId}${date}${amountCents}`,
  accountId: "a",
  date,
  amountCents,
  merchant: "m",
  rawDescription: "m",
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});

const categories = [cat("rent", "fixed"), cat("food", "flexible", true), cat("car", "non_monthly")];
const lines = [line("rent", 200000), line("food", 45000, 5000), line("car", 10000)];
const txs = [
  tx("rent", "2030-12-01", -200000),
  tx("food", "2030-12-03", -30000),
  tx("food", "2030-12-04", -5000),
  tx("food", "2030-11-30", -99999),
  tx("food", "2030-12-05", 1000),
  tx("car", "2030-12-06", -12000),
];

describe("budgetSections", () => {
  const sections = budgetSections("2030-12", categories, lines, txs, ALL);
  it("splits by variability in order", () => {
    expect(sections.map((s) => s.key)).toEqual(["fixed", "flexible", "non_monthly"]);
  });
  it("computes spent net of refunds, within the month", () => {
    const food = sections[1]?.rows[0];
    expect(food?.spentCents).toBe(34000);
    expect(food?.availableCents).toBe(16000);
    expect(food?.rolloverCents).toBe(5000);
    expect(food?.pct).toBeCloseTo(34000 / 50000);
    expect(food?.tone).toBe("good");
  });
  it("keeps a fully paid fixed bill neutral and flags it only when over", () => {
    const rent = sections[0]?.rows[0];
    expect(rent?.pct).toBe(1);
    expect(rent?.tone).toBe("accent");
    const over = budgetSections("2030-12", categories, [line("rent", 100000)], txs, ALL);
    expect(over[0]?.rows[0]?.tone).toBe("bad");
  });
  it("marks overspend", () => {
    const car = sections[2]?.rows[0];
    expect(car?.tone).toBe("bad");
    expect(car?.availableCents).toBe(-2000);
  });
  it("totals a section", () => {
    expect(sections[0]?.plannedCents).toBe(200000);
    expect(sections[0]?.spentCents).toBe(200000);
  });
});

describe("rows without a budget line", () => {
  it("still list enabled expense categories at zero", () => {
    const rows = budgetSections("2030-12", categories, [], [], ALL).flatMap((s) => s.rows);
    expect(rows.map((r) => r.category.id)).toEqual(["rent", "food", "car"]);
    expect(rows.every((r) => r.plannedCents === 0)).toBe(true);
  });

  it("lists every expense category with its spend when the month has no lines", () => {
    const sections = budgetSections(
      "2030-12",
      categories,
      [],
      txs.filter((t) => t.date.startsWith("2030-12")),
      ALL,
    );
    const rows = sections.flatMap((s) => s.rows);
    expect(rows.map((r) => [r.category.id, r.plannedCents, r.spentCents])).toEqual([
      ["rent", 0, 200000],
      ["food", 0, 34000],
      ["car", 0, 12000],
    ]);
  });
});

describe("turning categories off and hiding unused ones", () => {
  const extra = [...categories, cat("gym", "fixed")];
  const view = (opts: { off: string[]; showUnused: boolean }) =>
    budgetSections("2030-12", extra, lines, txs, opts);
  const ids = (opts: { off: string[]; showUnused: boolean }) =>
    view(opts).flatMap((s) => s.rows.map((r) => r.category.id));

  it("hides categories at $0 planned and $0 spent until asked", () => {
    expect(ids({ off: [], showUnused: false })).toEqual(["rent", "food", "car"]);
    expect(ids({ off: [], showUnused: true })).toEqual(["rent", "gym", "food", "car"]);
  });

  it("keeps a category with spend but no plan", () => {
    const spendOnly = budgetSections("2030-12", extra, [], txs, { off: [], showUnused: false });
    expect(spendOnly.flatMap((s) => s.rows.map((r) => r.category.id))).toEqual([
      "rent",
      "food",
      "car",
    ]);
  });

  it("drops an off category from the rows and the section totals", () => {
    const sections = view({ off: ["food"], showUnused: true });
    expect(sections.map((s) => s.key)).toEqual(["fixed", "non_monthly"]);
    expect(sections.reduce((n, s) => n + s.plannedCents, 0)).toBe(210000);
    expect(sections.reduce((n, s) => n + s.spentCents, 0)).toBe(212000);
  });

  it("lists the turned off categories", () => {
    expect(turnedOff(extra, ["food", "gym"]).map((c) => c.id)).toEqual(["food", "gym"]);
  });
});

describe("unplanned spending under Fixed", () => {
  const withSupplies = [...categories, cat("supplies", "fixed")];
  const spend = [...txs, tx("supplies", "2030-12-08", -4000)];
  const sections = budgetSections("2030-12", withSupplies, lines, spend, ALL);
  const keys = (id: string) => sections.find((s) => s.rows.some((r) => r.category.id === id))?.key;

  it("moves a fixed category with spend and no plan to Flex only", () => {
    expect(keys("supplies")).toBe("flexible");
    expect(keys("rent")).toBe("fixed");
    expect(sections.filter((s) => s.rows.some((r) => r.category.id === "supplies"))).toHaveLength(
      1,
    );
  });

  it("keeps it in Fixed while the month has no plan at all", () => {
    const empty = budgetSections("2030-12", withSupplies, [], spend, ALL);
    expect(empty[0]?.rows.map((r) => r.category.id)).toContain("supplies");
  });
});

describe("a $0 plan", () => {
  it("is still a plan, so a fixed category stays out of Flex", () => {
    const sections = budgetSections("2030-12", categories, [...lines, line("rent", 0)], txs, ALL);
    const keys = (id: string) =>
      sections.find((s) => s.rows.some((r) => r.category.id === id))?.key;
    expect(keys("rent")).toBe("fixed");
  });
});

describe("fillEmpty", () => {
  it("keeps only suggestions for categories with no line", () => {
    const suggested = [line("rent", 100), line("food", 200), line("car", 300)];
    expect(fillEmpty([line("food", 0)], suggested).map((l) => l.categoryId)).toEqual([
      "rent",
      "car",
    ]);
  });
});

describe("rows kept by history", () => {
  const history = new Set(["car"]);
  const ids = (keep?: Set<string>) =>
    budgetSections("2030-12", categories, [], [], {
      off: [],
      showUnused: false,
      ...(keep ? { keep } : {}),
    }).flatMap((s) => s.rows.map((r) => r.category.id));

  it("hides unused rows without history", () => {
    expect(ids()).toEqual([]);
  });

  it("keeps a row that has history even when it is unplanned and unspent", () => {
    expect(ids(history)).toEqual(["car"]);
  });
});

describe("plannedTotalCents", () => {
  it("adds the typed plans to the draft", () => {
    expect(plannedTotalCents([line("a", 30000)], [line("b", 12000), line("c", 500)])).toBe(42500);
  });
});

describe("budgetSections whole-dollar spent", () => {
  it("rounds every category the same way across all spending, so rows add up to the month", () => {
    const cats = [cat("a", "flexible"), cat("b", "flexible"), cat("c", "fixed")];
    const spend = [
      tx("a", "2030-12-02", -40640),
      tx("b", "2030-12-02", -32050),
      tx("c", "2030-12-02", -50050),
    ];
    const rows = budgetSections("2030-12", cats, [], spend, ALL).flatMap((s) => s.rows);
    const shown = rows.map((r) => r.shownSpentCents);
    expect(shown.reduce((a, b) => a + b, 0)).toBe(Math.round(122740 / 100) * 100);
    expect(rows.find((r) => r.category.id === "a")?.spentCents).toBe(40640);
  });
});
