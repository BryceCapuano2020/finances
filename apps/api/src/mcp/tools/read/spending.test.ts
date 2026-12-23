import { cashFlow, DEMO_TODAY, demoSnapshot, monthEnd } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { getSpending } from "./spending.ts";

type Row = {
  category_id: string;
  name: string;
  spent_cents: number;
  usual_cents: number | null;
  drift_cents: number | null;
};
const rows = (data: Record<string, unknown>) => data.rows as Row[];

it("returns the cash flow figures for a month", async () => {
  const { data } = await call(getSpending, { month: "2026-12" });
  const flow = cashFlow(demoSnapshot(), "2026-12-01", monthEnd("2026-12"), { today: DEMO_TODAY });
  expect(data.total_cents).toBe(flow.expenseCents);
  const nodes = flow.nodes.filter((n) => n.kind === "category");
  expect(nodes.length).toBeGreaterThan(5);
  for (const n of nodes) {
    expect(rows(data).find((r) => r.category_id === n.categoryId)).toMatchObject({
      name: n.label,
      spent_cents: n.valueCents,
      usual_cents: n.usualCents,
      drift_cents: n.usualCents === null ? null : n.valueCents - n.usualCents,
    });
  }
  expect(validateOutput(getSpending, data)).toBeNull();
});

it("sums the usual over rows that have one", async () => {
  const { data } = await call(getSpending, { month: "2026-12" });
  expect(data.usual_total_cents).toBe(rows(data).reduce((sum, r) => sum + (r.usual_cents ?? 0), 0));
});

it("takes a custom range", async () => {
  const { data } = await call(getSpending, { from: "2026-11-01", to: "2026-11-30" });
  expect(data).toMatchObject({ from: "2026-11-01", to: "2026-11-30" });
  expect(validateOutput(getSpending, data)).toBeNull();
});

it("adds tone and group when detailed", async () => {
  const { data } = await call(getSpending, { month: "2026-12", response_format: "detailed" });
  expect(rows(data)[0]).toHaveProperty("group");
  expect(validateOutput(getSpending, data)).toBeNull();
});

it("asks for a month or a range, not both", async () => {
  const result = await call(getSpending, {
    month: "2026-12",
    from: "2026-12-01",
    to: "2026-12-31",
  });
  expect(result.data).toMatchObject({ error: { code: "invalid_input" } });
  expect((await call(getSpending, {})).isError).toBe(true);
});

it("refuses a range that ends before it starts or is too long", async () => {
  expect((await call(getSpending, { from: "2026-12-02", to: "2026-12-01" })).isError).toBe(true);
  const long = await call(getSpending, { from: "2020-01-01", to: "2026-12-01" });
  expect(long.data).toMatchObject({ error: { code: "invalid_input" } });
});
