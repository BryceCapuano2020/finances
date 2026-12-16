import { expect, test } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { category, tx } from "../insights/testkit.ts";
import { headlineFigures } from "./headline.ts";

const snapshot = ledger({
  asOf: "2026-12-15",
  categories: [
    category({ id: "dining", variability: "flexible" }),
    category({ id: "pay", kind: "income" }),
  ],
  transactions: [
    tx({ id: "p", amountCents: 1049, categoryId: "pay", date: "2026-12-01", merchant: "Employer" }),
    spend("d", "2026-12-02", 551, "dining"),
  ],
});

test("saved subtracts exact cents and rounds once", () => {
  expect(headlineFigures(snapshot, "2026-12-15").savedCents).toBe(500);
});
