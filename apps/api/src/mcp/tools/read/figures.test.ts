import {
  accountFilterOptions,
  billsCardFigures,
  billsView,
  breakdownView,
  calendarView,
  cashFlowViews,
  DEMO_TODAY,
  demoSnapshot,
  monthEnd,
  netCents,
  otherByDay,
  planView,
  splitTransfers,
} from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call } from "../../../../test/mcp-read.ts";
import { listAccounts } from "./accounts.ts";
import { getCashFlow } from "./cashflow.ts";
import { getPlan } from "./plan.ts";
import { getSpending } from "./spending.ts";

const MONTH = "2026-12";
const snapshot = { ...demoSnapshot(), asOf: DEMO_TODAY };
const exact = { whole: false };

it("get_plan sections and top equal planView in exact cents", async () => {
  const { data } = await call(getPlan, { month: MONTH });
  const view = planView(snapshot, MONTH, { ...exact, showUnused: false });
  expect(data.top).toEqual({
    planned_cents: view.top.plannedCents,
    spent_cents: view.top.spentCents,
    left_cents: view.top.leftCents,
  });
  expect(data.sections).toEqual(
    view.sections.map((s) => ({
      key: s.key,
      label: s.label,
      planned_cents: s.plannedCents,
      spent_cents: s.spentCents,
      left_cents: s.leftCents,
      category_ids: s.rows.map((r) => r.id),
    })),
  );
  const lines = data.lines as { category_id: string; spent_cents: number; left_cents: number }[];
  for (const row of view.sections.flatMap((s) => s.rows))
    expect(lines.find((l) => l.category_id === row.id)).toMatchObject({
      planned_cents: row.planCents,
      rollover_cents: row.rolloverCents,
      spent_cents: row.spentCents,
      left_cents: row.leftCents,
      over_cents: row.overCents,
    });
  expect(validateOutput(getPlan, data)).toBeNull();
});

const cardFigures = (view: ReturnType<typeof billsView>) => {
  const card = billsCardFigures(
    planView(snapshot, MONTH, { ...exact, showUnused: false }).sections.find(
      (s) => s.key === "fixed",
    ),
    view,
  );
  return { card_paid_cents: card.paidCents, card_total_cents: card.totalCents };
};

it("get_plan bills equal billsView in exact cents", async () => {
  const { data } = await call(getPlan, { month: MONTH });
  const view = billsView(snapshot, MONTH, DEMO_TODAY, exact);
  expect(data.bills).toEqual({
    paid_cents: view.paidCents,
    left_cents: view.leftCents,
    ...cardFigures(view),
    rows: view.rows.map((r) => ({
      category_id: r.categoryId,
      name: r.name,
      due_date: r.dueDate,
      paid: r.paid,
      plan_cents: r.planCents,
      paid_cents: r.paidCents,
      entry_ids: expect.any(Array),
    })),
  });
});

it("get_plan bills left counts only the unpaid Bills card rows (owner decision 2026-12-15)", async () => {
  const { data } = await call(getPlan, { month: MONTH });
  const bills = data.bills as { left_cents: number; rows: { paid: boolean; plan_cents: number }[] };
  const unpaid = bills.rows.filter((r) => !r.paid).reduce((sum, r) => sum + r.plan_cents, 0);
  expect(bills.left_cents).toBe(unpaid);
  expect(bills.left_cents).toBe(46_599);
});

it("get_spending for a month returns the breakdown and calendar day totals", async () => {
  const { data } = await call(getSpending, { month: MONTH });
  const breakdown = breakdownView(snapshot, `${MONTH}-01`, monthEnd(MONTH), exact);
  const slice = (x: (typeof breakdown.slices)[number]): Record<string, unknown> => ({
    category_id: x.categoryId,
    name: x.name,
    spent_cents: x.cents,
    ...(x.inside ? { inside: x.inside.map(slice) } : {}),
  });
  expect(data.breakdown).toEqual({
    total_cents: breakdown.totalCents,
    slices: breakdown.slices.map(slice),
  });
  const calendar = calendarView(snapshot, MONTH, DEMO_TODAY, exact);
  const other = otherByDay(snapshot, MONTH);
  const kinds = new Map(snapshot.categories.map((c) => [c.id, c.kind]));
  const transfersOn = (date: string) => {
    const { transfers } = splitTransfers(other.get(date) ?? [], kinds);
    return transfers.length
      ? { transfer_count: transfers.length, transfer_net_cents: netCents(transfers) }
      : {};
  };
  expect(data.calendar).toEqual({
    total_cents: calendar.totalCents,
    future_bill_cents: calendar.futureBillCents,
    days: calendar.days
      .filter((d) => d.inMonth)
      .map((d) => ({
        date: d.date,
        spent_cents: d.spentCents,
        future_bill_cents: d.futureBillCents,
        ...transfersOn(d.date),
      })),
  });
  expect(validateOutput(getSpending, data)).toBeNull();
});

it("get_spending omits the breakdown and calendar for a free range", async () => {
  const { data } = await call(getSpending, { from: "2026-12-01", to: "2026-12-10" });
  expect(data.breakdown).toBeUndefined();
  expect(data.calendar).toBeUndefined();
});

it("get_cash_flow months equal cashFlowViews soFar and projected in exact cents", async () => {
  const { data } = await call(getCashFlow, { from_month: "2026-11", to_month: MONTH });
  const months = data.months as Record<string, unknown>[];
  expect(months).toHaveLength(2);
  for (const m of months) {
    const month = m.month as string;
    const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), DEMO_TODAY, exact);
    const shape = (h: typeof views.soFar.headline) => ({
      income_cents: h.incomeCents,
      spending_cents: h.spentCents,
      saved_cents: h.savedCents,
      savings_rate: h.ratePercent === null ? null : h.ratePercent / 100,
    });
    expect(m).toMatchObject(shape(views.soFar.headline));
    expect(m.projected).toEqual(shape(views.projected.headline));
  }
  expect(validateOutput(getCashFlow, data)).toBeNull();
});

it("list_accounts returns the account filter entries", async () => {
  const { data } = await call(listAccounts, {});
  expect(data.filter_entries).toEqual(
    accountFilterOptions(snapshot).map((o) => ({
      id: o.id,
      name: o.name,
      account_ids: o.accountIds,
    })),
  );
});

it("get_plan and get_spending give every shared category the same drift", async () => {
  const plan = await call(getPlan, { month: MONTH });
  const spending = await call(getSpending, { month: MONTH, limit: 200 });
  const drifts = new Map(
    (spending.data.rows as { category_id: string; drift_cents: number | null }[]).map((r) => [
      r.category_id,
      r.drift_cents,
    ]),
  );
  const lines = plan.data.lines as { category_id: string; drift_cents?: number | null }[];
  const shared = lines.filter((l) => drifts.has(l.category_id));
  expect(shared.length).toBeGreaterThan(0);
  for (const l of lines) expect(l).toHaveProperty("drift_cents");
  for (const l of shared) expect(l.drift_cents).toBe(drifts.get(l.category_id));
});
