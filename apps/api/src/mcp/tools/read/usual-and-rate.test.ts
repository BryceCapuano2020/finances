import { expect, it } from "vitest";
import { household, months, tx } from "../../../../test/household.ts";

it("gives overview drift against usual by today, as the screen chip does", async () => {
  // Each of six months: $500 on the 5th, $1,500 on the 20th. $800 spent by 10 September.
  const { ask } = await household("2026-09-10", {
    transactions: [
      ...months("2026-03", 6).flatMap((m) => [
        tx(`${m}-05`, -50_000, "groceries"),
        tx(`${m}-20`, -150_000, "dining"),
      ]),
      tx("2026-09-05", -80_000, "groceries"),
    ],
  });
  expect(await ask("get_overview")).toMatchObject({ usual_cents: 50_000, drift_cents: 30_000 });
});

it("has no savings rate before the month's pay lands", async () => {
  // $50 of interest and $2,000 rent. get_cash_flow and the screen show no rate.
  const { ask } = await household("2026-09-04", {
    transactions: [
      ...months("2026-03", 6).map((m) => tx(`${m}-15`, 500_000, "pay")),
      tx("2026-09-01", -200_000, "rent"),
      tx("2026-09-02", 5_000, "pay", { merchant: "Interest" }),
    ],
  });
  expect((await ask("get_plan")).savings.rate).toBeNull();
});

it("knows the usual for a month older than a year", async () => {
  // $400 of groceries every month since January 2024.
  const { ask } = await household("2026-09-10", {
    transactions: months("2024-01", 32).map((m) => tx(`${m}-05`, -40_000, "groceries")),
  });
  expect((await ask("get_spending", { month: "2025-09" })).usual_total_cents).toBe(40_000);
});
