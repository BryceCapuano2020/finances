import {
  cashFlowViews,
  categoryRuleId,
  comparePeriod,
  countedByParent,
  countedSpentCents,
  filterTransactions,
  heroFigures,
  includedFlexible,
  landedCurve,
  netCents,
  otherByDay,
  paybackNet,
  periodCompareAvailability,
  periodOf,
  projectedCurve,
  projectedFlexibleCents,
  upcomingCategoryBills,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory, makeRule, makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { getCashFlow } from "./tools/read/cashflow.ts";
import { getReviewQueue } from "./tools/read/review.ts";
import { getSpending } from "./tools/read/spending.ts";
import { searchTransactions } from "./tools/read/transactions.ts";

const EXACT = { whole: false };
const HISTORY = "2029-02-01";

describe("the Overview pace chart", () => {
  it.each([
    ["day", "usual"],
    ["week", "previous"],
    ["month", "usual"],
    ["month", "previous"],
    ["month", "lastYear"],
    ["year", "usual"],
  ] as const)("gives the %s curves against %s", async (kind, compare) => {
    const w = await screenWorld();
    const snapshot = await w.screen();
    const period = periodOf(kind, TODAY);
    const flexible = includedFlexible(snapshot);
    const cmp = comparePeriod(flexible, period, TODAY, compare, HISTORY);
    const out = await w.read(getSpending, { pace: kind, date: TODAY, compare });
    expect(out.pace).toMatchObject({
      from: period.start,
      to: period.end,
      spent_cents: cmp.current.at(-1),
      current_cents: cmp.current,
      reference_cents: cmp.referenceComplete ? cmp.reference : [],
    });
  });

  it("gives the projection, plan and left for this month", async () => {
    const w = await screenWorld();
    const snapshot = await w.screen();
    const period = periodOf("month", TODAY);
    const cmp = comparePeriod(includedFlexible(snapshot), period, TODAY, "usual", HISTORY);
    const curve = projectedCurve(cmp.current, cmp.reference);
    const end = projectedFlexibleCents(snapshot, "2030-02", TODAY, "usual", HISTORY);
    const hero = heroFigures(snapshot, "2030-02", TODAY);
    expect(curve).not.toBeNull();
    const out = await w.read(getSpending, { pace: "month" });
    expect(out.pace).toMatchObject({
      projected_cents: curve && end !== null ? landedCurve(curve, end) : curve,
      plan_cents: hero.flexPlanCents,
      left_cents: hero.flexLeftCents,
      days_left: hero.daysLeft,
    });
  });
});

describe("the pace chart with more history than the app loads", () => {
  // Three years of rows, each month dearer than the next, so an older month moves every average.
  const older = Array.from({ length: 30 }, (_, i) => {
    const month = `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
    return ["04", "13", "22"].map((day) =>
      makeTransaction({
        id: `old-${month}-${day}`,
        date: `${month}-${day}`,
        categoryId: "c1",
        amountCents: -40_000 + 500 * i,
      }),
    );
  }).flat();

  it.each([
    ["year", "2030-01-01", "usual"],
    ["month", "2030-01-10", "lastYear"],
    ["month", "2029-04-10", "usual"],
    ["week", "2029-03-12", "usual"],
    ["month", "2030-02-10", "usual"],
  ] as const)("matches the screen for the %s of %s against %s", async (kind, date, compare) => {
    const w = await screenWorld(older);
    const snapshot = await w.screen();
    const period = periodOf(kind, date);
    const available = periodCompareAvailability(snapshot, period, TODAY, HISTORY);
    const to = available[compare] ? compare : "usual";
    const cmp = comparePeriod(includedFlexible(snapshot), period, TODAY, to, HISTORY);
    const out = await w.read(getSpending, { pace: kind, date, compare });
    expect(out.pace.compare).toBe(to);
    expect(out.pace.current_cents).toEqual(cmp.current);
    expect(out.pace.reference_cents).toEqual(cmp.referenceComplete ? cmp.reference : []);
  });
});

describe("a pace date the screen cannot reach", () => {
  it.each(["day", "week", "month", "year"])("is refused for a %s", async (kind) => {
    const w = await screenWorld();
    await expect(w.read(getSpending, { pace: kind, date: "2090-12-31" })).rejects.toThrow(
      "invalid_input",
    );
  });
});

describe("the Overview calendar", () => {
  it("counts a day's transfers and their net", async () => {
    const w = await screenWorld();
    const rows = otherByDay(await w.screen(), "2030-02").get("2030-02-05") ?? [];
    const out = await w.read(getSpending, { month: "2030-02" });
    const day = out.calendar.days.find((d: { date: string }) => d.date === "2030-02-05");
    expect(day).toMatchObject({ transfer_count: 1, transfer_net_cents: netCents(rows) });
  });
});

describe("a cash flow answer with many categories", () => {
  it("fits without the projected rows", async () => {
    const many = Array.from({ length: 140 }, (_, i) => `k${i}`);
    const w = await screenWorld();
    await w.ledger.upsertCategories(
      many.map((id) => makeCategory({ id, name: `Category ${id}`, group: `Group ${id}` })),
    );
    await w.ledger.upsertTransactions(
      many.map((id) => makeTransaction({ id: `row-${id}`, date: "2030-02-03", categoryId: id })),
    );
    const out = await w.read(getCashFlow, {
      from_month: "2029-03",
      to_month: "2030-02",
      period: "year",
      date: TODAY,
    });
    expect(out.period.rows.length).toBeGreaterThan(140);
    expect(out.period.projected_rows).toBeUndefined();
  });
});

describe("the Cash flow table", () => {
  it("gives projected rows, change, share and upcoming bills", async () => {
    const w = await screenWorld();
    const added = await w.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Water",
          amount_cents: -3_100,
          category_id: "c2",
          cadence: { every: "month", interval: 1, day: 25 },
          anchor: "2030-02-25",
        },
      ],
    });
    expect(added.ok ? "" : added.error.message).toBe("");
    const snapshot = await w.screen();
    const { soFar, projected } = cashFlowViews(snapshot, "2030-02-01", "2030-02-28", TODAY, EXACT);
    const out = await w.read(getCashFlow, {
      from_month: "2030-02",
      to_month: "2030-02",
      period: "month",
      date: TODAY,
      projected: true,
    });
    const shape = (n: (typeof soFar.nodes)[number]) => ({
      id: n.id,
      cents: n.valueCents,
      landed_cents: n.landedCents,
      change_cents: n.changeCents,
      share_percent: n.sharePercent,
    });
    expect(out.period.rows).toMatchObject(soFar.nodes.map(shape));
    expect(out.period.projected_rows).toMatchObject(projected.nodes.map(shape));
    const due = upcomingCategoryBills(snapshot, "c2", TODAY, "2030-02-28");
    expect(due.length).toBeGreaterThan(0);
    const row = out.period.projected_rows.find((r: { id: string }) => r.id.endsWith("c2"));
    expect(row.upcoming_bills).toEqual(
      due.map((b) => ({ name: b.merchant, date: b.date, amount_cents: b.amountCents })),
    );
  });
});

describe("Transactions", () => {
  const paid = async () => {
    const w = await screenWorld([
      makeTransaction({ id: "dinner", date: "2030-02-02", amountCents: -9_000, categoryId: "c1" }),
      makeTransaction({ id: "back", date: "2030-02-03", amountCents: 3_000, categoryId: "c1" }),
    ]);
    const linked = await w.call("link_transactions", {
      action: "link",
      kind: "payback",
      charge_id: "dinner",
      payback_id: "back",
    });
    expect(linked.ok ? "" : linked.error.message).toBe("");
    return w;
  };

  it("gives gross, paid back and net for a charge paid back", async () => {
    const w = await paid();
    const snapshot = await w.screen();
    const byId = new Map(snapshot.transactions.map((t) => [t.id, t]));
    const charge = byId.get("dinner");
    const net = paybackNet(charge as never, snapshot.paybackLinks ?? [], byId);
    const out = await w.read(searchTransactions, { ids: ["dinner", "back"] });
    expect(out.rows[0].payback).toEqual({
      gross_cents: net?.grossCents,
      paid_back_cents: net?.paybackCents,
      net_cents: net?.netCents,
    });
    expect(out.rows[1].payback).toBeUndefined();
  });

  it("lists what a month counts and what was spent in it", async () => {
    const w = await paid();
    const snapshot = await w.screen();
    const counted = countedByParent(snapshot, ["2030-02"]);
    const ids = snapshot.transactions.filter((t) => counted.has(t.id)).map((t) => t.id);
    const out = await w.read(searchTransactions, { counted_month: "2030-02", limit: 100 });
    expect(out.rows.map((r: { id: string }) => r.id).sort()).toEqual(ids.sort());
    expect(out.spent_total_cents).toBe(countedSpentCents(snapshot, ids, "2030-02"));
  });

  const split = async (parts: [string | null, number][]) => {
    const w = await screenWorld([
      makeTransaction({
        id: "cut",
        date: "2030-02-06",
        amountCents: -10_000,
        categoryId: "c1",
        merchant: "Big Box",
        counterparty: "Zed Partner",
      }),
    ]);
    const done = await w.call("split_transaction", {
      id: "cut",
      lines: parts.map(([category, amount_cents]) => ({ category, amount_cents })),
    });
    expect(done.ok ? "" : done.error.message).toBe("");
    return w;
  };

  it.each([
    [
      "c2",
      [
        ["c1", -7_000],
        ["c2", -3_000],
      ],
    ],
    [
      "c1",
      [
        ["c2", -7_000],
        [null, -3_000],
      ],
    ],
    [
      "c1",
      [
        ["c1", -7_000],
        ["c2", -3_000],
      ],
    ],
  ] as const)("filters a counted month by %s as the list does", async (category, parts) => {
    const w = await split(parts as never);
    const snapshot = await w.screen();
    const counted = countedByParent(snapshot, ["2030-02"]);
    const rows = filterTransactions(
      snapshot.transactions.filter((t) => counted.has(t.id)),
      { categoryIds: [category] },
      snapshot.categories,
    ).map((t) => t.id);
    const out = await w.read(searchTransactions, {
      counted_month: "2030-02",
      category: [category],
      limit: 100,
    });
    expect(out.rows.map((r: { id: string }) => r.id).sort()).toEqual(rows.sort());
    expect(out.spent_total_cents).toBe(countedSpentCents(snapshot, rows, "2030-02"));
  });

  it("searches a counted month by the fields the list searches", async () => {
    const w = await split([
      ["c1", -7_000],
      ["c2", -3_000],
    ]);
    const search = (text: string) => w.read(searchTransactions, { counted_month: "2030-02", text });
    expect((await search("zed")).rows).toEqual([]);
    expect((await search("big box")).rows.map((r: { id: string }) => r.id)).toEqual(["cut"]);
  });

  it("searches a counted month by the name the list shows", async () => {
    const w = await screenWorld([
      makeTransaction({
        id: "masked",
        date: "2030-02-06",
        categoryId: "c1",
        merchant: "ACME (...1234) STORE",
      }),
    ]);
    const out = await w.read(searchTransactions, {
      counted_month: "2030-02",
      text: "Acme Store",
    });
    expect(out.rows.map((r: { id: string }) => r.id)).toEqual(["masked"]);
  });

  it("says which rule set a row", async () => {
    const w = await screenWorld([
      makeTransaction({ id: "ruled", date: "2030-02-04", merchant: "Coffee Spot" }),
    ]);
    await w.ledger.replaceRules("manual", [
      makeRule({
        id: "r9",
        criteria: { merchant: { op: "contains", value: "coffee" } },
        actions: { setCategoryId: "c1" },
      }),
    ]);
    const snapshot = await w.screen();
    const row = snapshot.transactions.find((t) => t.id === "ruled");
    const rule = categoryRuleId(snapshot.rules ?? [], row as never);
    expect(rule).toBe("r9");
    const out = await w.read(searchTransactions, { ids: ["ruled"], response_format: "detailed" });
    expect(out.rows[0].rule_id).toBe(rule);
  });

  it("gives net cost in Review too", async () => {
    const w = await paid();
    await w.db.prepare("UPDATE transactions SET reviewed = 0 WHERE id = 'dinner'").run();
    await w.db.prepare("DELETE FROM transaction_overrides WHERE transaction_id = 'dinner'").run();
    const out = await w.read(getReviewQueue, {});
    const row = out.rows.find((r: { transaction_id: string }) => r.transaction_id === "dinner");
    expect(row.payback).toMatchObject({ gross_cents: 9_000, paid_back_cents: 3_000 });
  });
});
