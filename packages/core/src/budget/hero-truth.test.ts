import { describe, expect, it } from "vitest";
import { account, category, line, tx } from "../insights/testkit.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { budgetRows } from "./budget-rows.ts";
import { HALF_YEAR, ledger, spend } from "./fixtures.ts";
import { heroFigures } from "./hero.ts";
import { countedSpending, spentCents } from "./spend.ts";

const usualPace = (snapshot: Parameters<typeof comparePeriod>[0], day: string) =>
  comparePeriod(snapshot, periodOf("month", day), day, "usual");

const withAccount = (over: object) => ({ accounts: [account({ id: "a1" })], ...over });

describe("never spending", () => {
  it("leaves out transfers to people and sent deposits", () => {
    const s = ledger(
      withAccount({
        transactions: [
          spend("food", "2026-12-02", 4000),
          tx({
            id: "p",
            date: "2026-12-03",
            amountCents: -9000,
            categoryId: "dining",
            providerCategory: "TRANSFER_OUT_OTHER_TRANSFER_OUT",
          }),
          tx({ id: "dep", date: "2026-12-04", amountCents: -250000, categoryId: "moves" }),
        ],
      }),
    );
    expect(countedSpending(s, "2026-12").map((t) => t.id)).toEqual(["food"]);
  });

  it("keeps merchant purchases made in a person to person app and account transfers", () => {
    const venmo = account({ id: "v", institution: "Venmo", subtype: "p2p" });
    const s = ledger({
      accounts: [venmo],
      transactions: [
        tx({
          id: "v1",
          accountId: "v",
          date: "2026-12-03",
          amountCents: -9000,
          categoryId: "dining",
        }),
        tx({
          id: "v2",
          accountId: "v",
          date: "2026-12-04",
          amountCents: -500,
          categoryId: "dining",
          providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
        }),
      ],
    });
    expect(countedSpending(s, "2026-12").map((t) => t.id)).toEqual(["v1", "v2"]);
  });
});

describe("paybacks", () => {
  it("come off the day of the expense, so the line ends at spent", () => {
    const s = ledger(
      withAccount({
        transactions: [
          spend("a", "2026-12-01", 10000),
          { ...spend("r", "2026-12-02", 0), amountCents: 3000 },
          spend("b", "2026-12-03", 1000),
        ],
      }),
    );
    expect(usualPace(s, "2026-12-03").current).toEqual([0, 7000, 7000, 8000]);
    expect(spentCents(countedSpending(s, "2026-12"))).toBe(8000);
  });

  it("dip on the day they arrive when nothing to repay came before", () => {
    const s = ledger(
      withAccount({
        transactions: [
          { ...spend("r", "2026-12-01", 0), amountCents: 500 },
          spend("a", "2026-12-02", 10000),
        ],
      }),
    );
    expect(usualPace(s, "2026-12-02").current).toEqual([0, -500, 9500]);
  });

  it("keep the usual curves non-decreasing when they repay an expense", () => {
    const s = ledger(
      withAccount({
        transactions: HALF_YEAR.flatMap((m) => [
          spend(`a-${m}`, `${m}-02`, 10000),
          { ...spend(`r-${m}`, `${m}-05`, 0), amountCents: 4000 },
        ]),
      }),
    );
    const { reference: average } = usualPace(s, "2026-12-03");
    expect(average.every((v, i) => i === 0 || v >= (average[i - 1] ?? 0))).toBe(true);
  });
});

describe("pace tracks all spending", () => {
  it("counts fixed and non-monthly categories, and the hero matches the line", () => {
    const s = ledger(
      withAccount({
        transactions: [
          spend("d", "2026-12-01", 1000),
          spend("r", "2026-12-01", 100000, "rent"),
          spend("i", "2026-12-01", 50000, "insurance"),
        ],
      }),
    );
    expect(usualPace(s, "2026-12-02").current).toEqual([0, 151000, 151000]);
    expect(heroFigures(s, "2026-12", "2026-12-02").spentCents).toBe(151000);
  });
});

describe("budgetRows", () => {
  const cats = [
    category({ id: "over" }),
    category({ id: "drifty" }),
    category({ id: "near" }),
    category({ id: "calm" }),
    category({ id: "free" }),
    category({ id: "idle" }),
  ];
  const month = "2026-12";
  const usual = HALF_YEAR.map((m) => spend(`u-${m}`, `${m}-10`, 31000, "drifty"));
  const s = ledger({
    asOf: "2026-12-20",
    categories: cats,
    budget: [
      line({ categoryId: "over", plannedCents: 10000 }),
      line({ categoryId: "drifty", plannedCents: 90000 }),
      line({ categoryId: "near", plannedCents: 10000 }),
      line({ categoryId: "calm", plannedCents: 100000 }),
      line({ categoryId: "idle", plannedCents: 5000 }),
    ],
    transactions: [
      ...usual,
      spend("o", "2026-12-02", 15000, "over"),
      spend("d", "2026-12-03", 60000, "drifty"),
      spend("n", "2026-12-04", 9000, "near"),
      spend("c", "2026-12-05", 2000, "calm"),
      spend("f", "2026-12-06", 7000, "free"),
    ],
  });
  const rows = budgetRows(s, month, "2026-12-20");

  it("orders over budget, then drift, then closest to limit, then the rest by spend", () => {
    expect(rows.map((r) => r.categoryId)).toEqual([
      "over",
      "drifty",
      "near",
      "free",
      "calm",
      "idle",
    ]);
  });

  it("reports left and planned, null when unbudgeted, and keeps the plan when over", () => {
    expect(rows[0]).toMatchObject({ plannedCents: 10000, spentCents: 15000, leftCents: -5000 });
    expect(rows.find((r) => r.categoryId === "free")).toMatchObject({
      plannedCents: null,
      leftCents: null,
      driftCents: null,
    });
    expect(rows.find((r) => r.categoryId === "drifty")?.driftCents).toBeGreaterThan(0);
  });

  it("drops unbudgeted categories with nothing spent", () => {
    const quiet = budgetRows(
      { ...s, categories: [...cats, category({ id: "ghost" })] },
      month,
      "2026-12-20",
    );
    expect(quiet.map((r) => r.categoryId)).not.toContain("ghost");
  });
});
