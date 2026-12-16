import { describe, expect, it } from "vitest";
import { account, tx } from "../insights/testkit.ts";
import { HALF_YEAR, ledger, monthly, spend } from "./fixtures.ts";
import {
  categoryAverages,
  flexibleAverage,
  flexibleSpentCents,
  projectedFlexibleCents,
  uncategorizedFlexibleCents,
} from "./index.ts";

const today = "2026-12-13";
const lost = (id: string, date: string, cents: number) =>
  tx({ id, date, amountCents: -cents, categoryId: null });

const history = [
  ...monthly("dining", HALF_YEAR, [10000, 10000, 10000, 10000, 10000, 10000]),
  ...HALF_YEAR.map((m) => lost(`lost-${m}`, `${m}-05`, 4000)),
];

const month = (extra = [lost("lost-now", "2026-12-08", 2500)]) =>
  ledger({
    asOf: today,
    accounts: [account({ id: "a1" }), account({ id: "a2" })],
    transactions: [...history, spend("dining-now", "2026-12-03", 1500), ...extra],
  });

describe("uncategorized spending is flexible", () => {
  it("adds an uncategorized charge to flexible spent", () => {
    expect(flexibleSpentCents(month(), "2026-12")).toBe(1500 + 2500);
    expect(uncategorizedFlexibleCents(month(), "2026-12")).toBe(2500);
  });

  it("includes uncategorized history in the average", () => {
    expect(flexibleAverage(month(), "2026-12", today).monthCents).toBe(10000 + 4000);
    const row = categoryAverages(month(), "2026-12", today).find(
      (a) => a.categoryId === "Uncategorized",
    );
    expect(row?.avgMonthCents).toBe(4000);
  });

  it("keeps the average equal to the sum of its rows", () => {
    const rows = categoryAverages(month(), "2026-12", today).reduce(
      (total, a) => total + a.avgMonthCents,
      0,
    );
    expect(flexibleAverage(month(), "2026-12", today).monthCents).toBe(rows);
  });

  it("projects with the uncategorized rest", () => {
    expect(projectedFlexibleCents(month(), "2026-12", today)).toBeGreaterThanOrEqual(4000);
  });

  it("leaves an uncategorized transfer out", () => {
    const transfer = [
      tx({
        id: "out",
        accountId: "a1",
        date: "2026-12-09",
        amountCents: -50000,
        categoryId: null,
        providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER",
      }),
      tx({
        id: "in",
        accountId: "a2",
        date: "2026-12-09",
        amountCents: 50000,
        categoryId: null,
        providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER",
      }),
    ];
    expect(flexibleSpentCents(month(transfer), "2026-12")).toBe(1500);
  });

  it("nets uncategorized money in against flexible spent", () => {
    const deposit = [tx({ id: "dep", date: "2026-12-09", amountCents: 9000, categoryId: null })];
    expect(flexibleSpentCents(month(deposit), "2026-12")).toBe(1500 - 9000);
  });
});
