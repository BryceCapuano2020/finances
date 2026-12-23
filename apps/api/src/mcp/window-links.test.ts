import { breakdownView, planView, yearView } from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getSpending } from "./tools/read/spending.ts";

const EXACT = { whole: false };

const linkedAcrossTheWindow = async () => {
  const w = await screenWorld([
    makeTransaction({ id: "charge", date: "2029-01-13", amountCents: -100 }),
    makeTransaction({
      id: "back",
      date: "2029-02-20",
      amountCents: 2_500,
      categoryId: "move",
      accountId: "a2",
    }),
    makeTransaction({
      id: "spend",
      date: "2029-02-17",
      amountCents: -2_500,
      categoryId: "c2",
      accountId: "a3",
    }),
  ]);
  await w.db
    .prepare(
      "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('l','charge','back',1)",
    )
    .run();
  return w;
};

describe("a payback whose charge is older than the loaded window", () => {
  it("stays linked in the plan and the year section, as on the screen", async () => {
    const w = await linkedAcrossTheWindow();
    const screen = await w.screen();
    const lines = planView(screen, "2029-02", { ...EXACT, showUnused: false }).sections;
    const out = await w.read(getPlan, { month: "2029-02" });
    expect(out.lines.map((l: any) => [l.category_id, l.spent_cents])).toEqual(
      lines.flatMap((sec) => sec.rows.map((r) => [r.id, r.spentCents])),
    );
    const view = yearView(screen, 2029, TODAY, "2029-02-01", undefined, EXACT);
    const { year_view } = await w.read(getSpending, { year: 2029 });
    expect(year_view.total_cents).toBe(view.totalCents);
  });

  it("stays linked in a day's and a month's Breakdown", async () => {
    const w = await linkedAcrossTheWindow();
    const screen = await w.screen();
    for (const [from, to] of [
      ["2029-02-17", "2029-02-17"],
      ["2029-02-01", "2029-02-28"],
    ] as const) {
      const { breakdown } = await w.read(getSpending, { from, to });
      expect(breakdown.total_cents).toBe(breakdownView(screen, from, to, EXACT).totalCents);
    }
  });
});

