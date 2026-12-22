import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { category, line, tx, withSnapshot } from "../insights/testkit.ts";
import { budgetFor } from "./for-month.ts";
import { mergeOlderCategory, monthSpendByCategory, windowed } from "./older.ts";

// Rows that net each other can sit on both sides of the loaded window. All households are synthetic.

const car = category({ id: "car", variability: "flexible", rollover: true });
const gas = category({ id: "gas", variability: "flexible" });
const move = (id: string, date: string, amountCents: number, over: Partial<Transaction> = {}) =>
  tx({ id, date, amountCents, categoryId: "car", merchant: "Shop", ...over });

const household = (transactions: Transaction[], extra: Partial<Snapshot> = {}) =>
  withSnapshot({
    asOf: "2026-12-22",
    categories: [car, gas],
    budget: ["2025-11", "2025-12", "2026-12"].map((month) =>
      line({ month, categoryId: "car", plannedCents: 100_000 }),
    ),
    transactions,
    ...extra,
  });

const december = (s: Snapshot) => monthSpendByCategory(s, "2025-12").get("car") ?? 0;
const carried = (s: Snapshot) => budgetFor(s, "2026-12")[0]?.rolloverCents;
const bothAgree = (full: Snapshot, from = "2025-12-01") => {
  const cut = windowed(full, from);
  expect([december(cut), carried(cut)]).toEqual([december(full), carried(full)]);
};

describe("netting across the window edge", () => {
  it("takes a linked payback off once", () => {
    bothAgree(
      household([move("charge", "2025-11-20", -50_000), move("back", "2025-12-05", 30_000)], {
        paybackLinks: [{ id: "l", chargeId: "charge", paybackId: "back", confirmed: true }],
      }),
    );
  });

  it("counts a posted row and its pending twin once", () => {
    bothAgree(
      household([
        move("posted", "2025-11-30", -50_000),
        move("pending", "2025-12-01", -50_000, { pending: true }),
      ]),
    );
  });

  it("drops both sides of a transfer", () => {
    bothAgree(
      household([
        move("out", "2025-11-30", -50_000, { categoryId: null, accountId: "a" }),
        move("in", "2025-12-01", 50_000, { categoryId: null, accountId: "b" }),
      ]),
    );
  });

  it("keeps the start of a month the range begins inside", () => {
    bothAgree(household([move("early", "2025-12-02", -40_000)]), "2025-12-15");
  });
});

describe("totals after an edit", () => {
  const loaded = windowed(
    household([move("gas", "2025-03-05", -70_000, { categoryId: "gas" })]),
    "2025-12-01",
  );
  const march = (s: Snapshot) => [...monthSpendByCategory(s, "2025-03")];

  it("moves a merged category's totals to the target", () => {
    const older = loaded.older && mergeOlderCategory(loaded.older, "gas", "car");
    expect(march({ ...loaded, ...(older && { older }) })).toEqual([["car", 70_000]]);
  });

  it("drops the totals of a category that became a transfer", () => {
    const changed = { ...loaded, categories: [car, { ...gas, kind: "transfer" as const }] };
    expect(march(changed)).toEqual([]);
  });
});
