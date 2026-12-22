import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { category, line, tx, withSnapshot } from "../insights/testkit.ts";
import { sinkingFunds } from "./sinking-funds.ts";

const settings = {
  savingsTargetCents: 0,
  offCategoryIds: [],
  sinkingFunds: [{ categoryId: "tax", targetCents: 120_000, dueDate: "2027-01-05" }],
};

const budget = Array.from({ length: 11 }, (_, i) =>
  line({
    month: `2026-${String(i + 2).padStart(2, "0")}`,
    categoryId: "tax",
    plannedCents: 10_000,
  }),
);

const charge = (date: string, amountCents: number, id = `${date}-${amountCents}`) =>
  tx({ id, date, amountCents, categoryId: "tax" });

const fund = (today: string, transactions: Transaction[]) =>
  sinkingFunds(
    withSnapshot({
      asOf: today,
      categories: [category({ id: "tax", variability: "non_monthly" })],
      transactions,
      budget,
    }),
    today,
    settings,
  )[0];

describe("a sinking fund charged shortly before its date", () => {
  it("closes the cycle and starts saving for next year", () => {
    expect(fund("2026-12-30", [charge("2026-12-29", -120_000)])).toMatchObject({
      nextDueDate: "2028-01-05",
      savedCents: 0,
      monthlySetAsideCents: 9_231,
    });
  });

  it("closes it when the charge comes in two rows", () => {
    const rows = [charge("2026-12-30", -60_000, "a"), charge("2026-12-30", -60_000, "b")];
    expect(fund("2026-12-30", rows)?.nextDueDate).toBe("2028-01-05");
  });

  it("closes it on the due date", () => {
    expect(fund("2027-01-05", [charge("2027-01-05", -118_000)])?.nextDueDate).toBe("2028-01-05");
  });

  it("closes it when the premium came in lower than the target", () => {
    expect(fund("2026-12-30", [charge("2026-12-29", -70_000)])?.nextDueDate).toBe("2028-01-05");
  });

  it("closes it 7 days early and not 8", () => {
    expect(fund("2026-12-30", [charge("2026-12-29", -120_000)])?.nextDueDate).toBe("2028-01-05");
    expect(fund("2026-12-30", [charge("2026-12-28", -120_000)])?.nextDueDate).toBe("2027-01-05");
  });

  it("keeps it open when the charge was refunded", () => {
    const rows = [charge("2026-12-29", -120_000), charge("2026-12-30", 120_000)];
    expect(fund("2026-12-30", rows)?.nextDueDate).toBe("2027-01-05");
  });

  it("keeps it open for a charge months early", () => {
    expect(fund("2026-12-30", [charge("2026-09-01", -120_000)])?.nextDueDate).toBe("2027-01-05");
  });
});

describe("a sinking fund with no target yet", () => {
  it("keeps the date that was saved after a charge inside the 7 days", () => {
    const snapshot = withSnapshot({
      asOf: "2026-12-30",
      transactions: [charge("2026-12-29", -500)],
    });
    const [empty] = sinkingFunds(snapshot, "2026-12-30", {
      ...settings,
      sinkingFunds: [{ categoryId: "tax", targetCents: 0, dueDate: "2027-01-05" }],
    });
    expect(empty?.nextDueDate).toBe("2027-01-05");
  });
});
