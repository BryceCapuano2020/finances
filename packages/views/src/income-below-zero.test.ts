import { demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { describe, expect, test } from "vitest";
import { cashFlow } from "./cash-flow.ts";
import { incomeActivity } from "./cash-flow-income.ts";

const base = demoSnapshot();
const template = base.transactions[0] as Transaction;
const salary = base.categories.find((c) => c.kind === "income") as Snapshot["categories"][number];
const side = { ...salary, id: "side", name: "Sample Side" };
const row = (id: string, amountCents: number, categoryId: string): Transaction => ({
  ...template,
  id,
  date: "2026-11-05",
  amountCents,
  categoryId,
  merchant: id,
  pending: false,
  countAsSpending: true,
});
const pay = salary.id;
const snapshot: Snapshot = {
  ...base,
  asOf: "2026-12-15",
  categories: [...base.categories, side],
  transactions: [row("pay", 300000, pay), row("out1", -2100, side.id), row("out2", -1200, side.id)],
  transferPairs: [],
  paybackLinks: [],
  rules: [],
  schedule: [],
  recurring: [],
};

interface Shown {
  figures: { label: string; value: string }[];
  table: { id: string; value: string }[];
  panel: {
    figures: { label: string; value: string }[];
    days?: { rows: unknown[] }[];
    rows?: unknown[];
  } | null;
}

describe("an income category below zero", () => {
  const view = cashFlow(
    { snapshot, today: "2026-12-15" },
    { p: "month:2026-11-01", selected: `inc:${side.id}` },
  ) as Shown;

  test("reads with its minus in Income, its row and its panel", () => {
    expect(view.figures.find((f) => f.label === "Income")?.value).toBe("$2,967");
    expect(view.table.find((r) => r.id === `inc:${side.id}`)?.value).toBe("-$33");
    expect(view.panel?.figures[0]).toEqual({ label: "Received", value: "-$33" });
  });

  test("lists the rows that make it", () => {
    expect(JSON.stringify(view.panel)).toContain("out1");
    expect(JSON.stringify(view.panel)).toContain("out2");
  });
});

test("the Uncategorized income panel lists money in only", () => {
  const rows = incomeActivity(
    {
      ...snapshot,
      transactions: [row("charge", -4500, ""), row("back", 700, "")],
      categories: snapshot.categories,
    },
    "inc:Uncategorized",
    "2026-11-01",
    "2026-11-30",
  );
  expect(rows.map((t) => t.id)).toEqual(["back"]);
});

test("Saved shows as a draw when Income is below zero", () => {
  const view = cashFlow(
    { snapshot: { ...snapshot, transactions: [row("out1", -2100, side.id)] }, today: "2026-12-15" },
    { p: "month:2026-11-01" },
  ) as Shown & { lead: { label: string; value: string } };
  expect(view.lead).toMatchObject({ label: "From savings", value: "$21" });
});
