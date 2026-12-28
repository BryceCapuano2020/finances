import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { flexibleSpentCents } from "../budget/averages.ts";
import { yearView } from "../budget/year.ts";
import type { Snapshot } from "../domain.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { periodOf } from "../period/period.ts";
import { CATEGORIES, household, MONTH, money, TODAY } from "../testkit/plan-household.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { overviewStrip } from "./overview.ts";
import { flexibleShownCents, planView } from "./plan.ts";

const onBudget = (snapshot: Snapshot, month: string, today: string, whole: boolean) =>
  planView(snapshot, month, { whole, today, averages: true }).flexibleTile?.spentCents ?? 0;

const flexible = (id: string) => category({ id, variability: "flexible" });
const fixed = (id: string) => category({ id, variability: "fixed" });
const spend = (categoryId: string, cents: number) =>
  tx({ id: categoryId, categoryId, amountCents: -cents, date: "2026-12-03" });

const uneven = withSnapshot({
  categories: [flexible("a"), flexible("b"), fixed("c"), fixed("d")],
  transactions: [spend("a", 1_030), spend("b", 1_030), spend("c", 1_090), spend("d", 1_090)],
  budget: [{ month: "2026-12", categoryId: "a", plannedCents: 5_000, rolloverCents: 0 }],
});

describe("flexible spent in whole dollars", () => {
  it("is the Budget figure where rounding the flexible cents would differ", () => {
    expect(onBudget(uneven, "2026-12", "2026-12-10", true)).toBe(2_000);
    expect(flexibleShownCents(uneven, "2026-12")).toBe(2_000);
    expect(flexibleShownCents(uneven, "2026-12", { whole: false })).toBe(2_060);
  });

  it("leaves to spend against that figure", () => {
    const strip = overviewStrip(uneven, periodOf("month", "2026-12-10"), "2026-12-10");
    expect(strip.flexible?.leftLabel).toBe("$30 to spend");
  });

  it("fills the year's month bar and total with it", () => {
    const view = yearView(uneven, 2026, "2026-12-10", undefined, undefined, { whole: true });
    expect(view.months.at(-1)?.cents).toBe(2_000);
    expect(view.totalCents).toBe(2_000);
  });

  it("counts a hidden non-monthly category everywhere, as Budget's Hidden row does", () => {
    const hidden = withSnapshot({
      categories: [
        flexible("a"),
        category({ id: "trips", variability: "non_monthly", disabled: true }),
      ],
      transactions: [
        { ...spend("a", 10_000), id: "jan", date: "2026-01-05" },
        spend("a", 5_000),
        spend("trips", 90_000),
      ],
    });
    const view = yearView(hidden, 2026, "2026-12-10", undefined, undefined, { whole: true });
    expect(view.months[0]?.cents).toBe(10_000);
    expect(view.months.at(-1)?.cents).toBe(95_000);
    expect(flexibleSpentCents(hidden, "2026-12")).toBe(95_000);
  });

  it("is the pace chart's figure to the cent, hidden categories included", () => {
    holds(
      fc.tuple(snapshotArb, fc.subarray(["fun", "gifts", "travel"])),
      ([{ snapshot, month }, hidden]) => {
        const some = {
          ...snapshot,
          categories: snapshot.categories.map((c) => ({ ...c, disabled: hidden.includes(c.id) })),
        };
        expect(flexibleShownCents(some, month, { whole: false })).toBe(
          flexibleSpentCents(some, month),
        );
      },
      500,
    );
  });

  it("is what Budget shows for any ledger", () => {
    holds(
      fc.tuple(snapshotArb, fc.boolean(), fc.subarray(["fun", "gifts", "travel"])),
      ([{ snapshot, month, today }, whole, hidden]) => {
        const some = {
          ...snapshot,
          categories: snapshot.categories.map((c) => ({ ...c, disabled: hidden.includes(c.id) })),
        };
        expect(flexibleShownCents(some, month, { whole })).toBe(
          onBudget(some, month, today, whole),
        );
      },
      500,
    );
  });

  it("is what Budget shows when bills take money from a category", () => {
    holds(
      fc.tuple(household, fc.array(money(1, 90_000), { maxLength: 4 })),
      ([home, extra]) => {
        const snapshot = {
          ...home,
          categories: CATEGORIES,
          transactions: [
            ...home.transactions,
            ...extra.map((cents, i) =>
              tx({ id: `x${i}`, categoryId: "flex", amountCents: -cents, date: `${MONTH}-05` }),
            ),
          ],
        };
        expect(flexibleShownCents(snapshot, MONTH)).toBe(onBudget(snapshot, MONTH, TODAY, true));
      },
      300,
    );
  });
});
