import {
  accountCheckAt,
  analyzeRules,
  billView,
  cashFlowViews,
  categoryAverages,
  categoryRuleId,
  comparePeriod,
  countedByParent,
  countedSpentCents,
  countTransactions,
  filterTransactions,
  heroFigures,
  includedFlexible,
  lacksCompared,
  landedCurve,
  listedSpentCents,
  longerStart,
  movedCents,
  needsSignIn,
  netCents,
  otherByDay,
  paybackNet,
  periodCompareAvailability,
  periodOf,
  planViews,
  projectedCurve,
  projectedFlexibleCents,
  runCounts,
  staleAccounts,
  upcomingCategoryBills,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeCategory, makeRule, makeTransaction } from "../../test/builders.ts";
import { screenWorld, TODAY } from "../../test/mcp/screen.ts";
import { fakeApply, SYNC_ACTOR } from "../../test/sync/sync-command.ts";
import { listAccounts } from "./tools/read/accounts.ts";
import { getCashFlow } from "./tools/read/cashflow.ts";
import { listChanges } from "./tools/read/changes.ts";
import { getPlan } from "./tools/read/plan.ts";
import { getRecurring } from "./tools/read/recurring.ts";
import { getReference } from "./tools/read/reference.ts";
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
    const period = periodOf(kind, date);
    const app = await w.screen();
    const lacks = lacksCompared(app, period, compare);
    const since = lacks ? longerStart(TODAY) : HISTORY;
    const snapshot = since === HISTORY ? app : await w.screen(since);
    const available = periodCompareAvailability(snapshot, period, TODAY, since);
    const to = available[compare] ? compare : "usual";
    const cmp = comparePeriod(includedFlexible(snapshot), period, TODAY, to, since);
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
    const listed = snapshot.transactions.filter((t) => rows.includes(t.id));
    expect(out.spent_total_cents).toBe(listedSpentCents(snapshot, listed, [category]));
  });

  it.each([100, 70, 30])("finds a split row of 100 by the amount %d", async (amount) => {
    const w = await split([
      ["c1", -7_000],
      ["c2", -3_000],
    ]);
    const cents = amount * 100;
    for (const query of [
      { amount: { min_cents: cents, max_cents: cents } },
      { text: `${amount}.00` },
    ]) {
      const out = await w.read(searchTransactions, query);
      expect(out.rows.map((r: { id: string }) => r.id)).toContain("cut");
    }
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

describe("accounts", () => {
  it("flags the accounts the net worth chart calls stale", async () => {
    const w = await screenWorld();
    const snapshot = await w.screen();
    const stale = staleAccounts(
      snapshot.accounts,
      TODAY,
      (a) => accountCheckAt(a, []),
      (a) => needsSignIn(a, []),
    ).map((a) => a.id);
    expect(stale.length).toBeGreaterThan(0);
    const out = await w.read(listAccounts, {});
    const flagged = out.rows.filter((r: { stale?: boolean }) => r.stale);
    expect(flagged.map((r: { id: string }) => r.id).sort()).toEqual(stale.sort());
  });
});

describe("Budget, bills and categories", () => {
  it("gives the gap between flexible spending and its average", async () => {
    const w = await screenWorld();
    const tile = planViews(await w.screen(), "2030-02", {
      ...EXACT,
      showUnused: false,
      averages: true,
      today: TODAY,
      historyFrom: HISTORY,
    }).shown.flexibleTile;
    expect(tile).toBeDefined();
    expect(tile?.avgToDateCents).toBeGreaterThan(0);
    const out = await w.read(getPlan, { month: "2030-02" });
    expect(out.flexible_vs_avg_cents).toBe(tile?.vsAvgCents);
  });

  it("counts an idle category's average in the flexible gap", async () => {
    const w = await screenWorld();
    await w.ledger.upsertCategories([makeCategory({ id: "gifts", name: "Gifts" })]);
    await w.ledger.upsertTransactions(
      ["2029-11", "2029-12", "2030-01"].map((month) =>
        makeTransaction({
          id: `gift-${month}`,
          date: `${month}-10`,
          amountCents: -30_000,
          categoryId: "gifts",
        }),
      ),
    );
    const snapshot = await w.screen();
    const keep = new Set(
      categoryAverages(snapshot, "2030-02", TODAY)
        .filter((a) => a.avgMonthCents > 0)
        .map((a) => a.categoryId),
    );
    const tile = planViews(snapshot, "2030-02", {
      ...EXACT,
      showUnused: false,
      keep,
      averages: true,
      today: TODAY,
      historyFrom: HISTORY,
    }).shown.flexibleTile;
    expect(tile?.vsAvgCents).toBeLessThan(0);
    const out = await w.read(getPlan, { month: "2030-02" });
    expect(out.flexible_vs_avg_cents).toBe(tile?.vsAvgCents);
  });

  it("lists a bill's last payments", async () => {
    const w = await screenWorld([
      makeTransaction({
        id: "water",
        date: "2030-02-07",
        amountCents: -3_100,
        categoryId: "c2",
        merchant: "Water",
      }),
    ]);
    await w.call("save_schedule_entry", {
      entries: [
        {
          kind: "bill",
          name: "Water",
          amount_cents: -3_100,
          category_id: "c2",
          cadence: { every: "month", interval: 1, day: 7 },
          anchor: "2030-02-07",
        },
      ],
    });
    const snapshot = await w.screen();
    const entry = snapshot.schedule?.find((e) => e.name === "Water");
    const paid = billView(snapshot, "2030-02", TODAY, entry?.id ?? "", EXACT)?.payments ?? [];
    expect(paid.length).toBeGreaterThan(0);
    const out = await w.read(getRecurring, { response_format: "detailed" });
    const row = out.rows.find((r: { stream_key: string }) => r.stream_key === entry?.id);
    expect(row.payments).toEqual(
      paid.map((p) => ({ transaction_id: p.id, date: p.date, amount_cents: 0 - p.shownCents })),
    );
  });

  it("gives each bill of a fixed category only its own payments", async () => {
    const w = await screenWorld(
      [
        ["Water", -3_100],
        ["Power", -8_800],
      ].map(([merchant, amount]) =>
        makeTransaction({
          id: `paid-${merchant}`,
          date: "2030-02-07",
          amountCents: amount as number,
          categoryId: "c2",
          merchant: merchant as string,
        }),
      ),
    );
    await w.db.prepare("UPDATE categories SET variability = 'fixed' WHERE id = 'c2'").run();
    const added = await w.call("save_schedule_entry", {
      entries: [
        ["Water", -3_100],
        ["Power", -8_800],
      ].map(([name, amount_cents]) => ({
        kind: "bill",
        name,
        amount_cents,
        category_id: "c2",
        cadence: { every: "month", interval: 1, day: 7 },
        anchor: "2030-02-07",
      })),
    });
    expect(added.ok ? "" : added.error.message).toBe("");
    const out = await w.read(getRecurring, { response_format: "detailed" });
    const paid = Object.fromEntries(
      out.rows.map((r: { merchant: string; payments?: { transaction_id: string }[] }) => [
        r.merchant,
        r.payments?.map((p) => p.transaction_id),
      ]),
    );
    expect(paid.Water).toEqual(["paid-Water"]);
    expect(paid.Power).toEqual(["paid-Power"]);
  });

  it("counts each category's transactions", async () => {
    const w = await screenWorld();
    const counts = countTransactions((await w.screen()).transactions);
    const out = await w.read(getReference, {
      sections: ["categories"],
      response_format: "detailed",
    });
    for (const c of out.categories) expect(c.transaction_count).toBe(counts.get(c.id) ?? 0);
  });
});

describe("Rules", () => {
  const rules = [
    makeRule({
      id: "r1",
      criteria: { merchant: { op: "contains", value: "market" } },
      actions: { setCategoryId: "c1" },
    }),
    makeRule({
      id: "r2",
      criteria: { merchant: { op: "contains", value: "market" } },
      actions: { setCategoryId: "c1" },
    }),
    makeRule({
      id: "r3",
      criteria: { merchant: { op: "eq", value: "Market" } },
      actions: { setCategoryId: "c2" },
    }),
  ];

  it("names the duplicate and blocked rules", async () => {
    const w = await screenWorld();
    await w.ledger.replaceRules("manual", rules);
    const stats = analyzeRules(rules, (await w.screen()).transactions);
    expect(stats[1]?.duplicateOf).toBe("r1");
    expect(stats[2]?.blockedBy).toBe("r1");
    const out = await w.read(getReference, { sections: ["rules"], response_format: "detailed" });
    expect(out.rules[1].duplicate_of).toBe("r1");
    expect(out.rules[2].blocked_by).toBe("r1");
    expect(out.rules[0].duplicate_of).toBeUndefined();
  });

  it.each([
    ["a new rule, tried first", undefined],
    ["an edit, tried in its place", "r3"],
  ])("previews an unsaved rule as the editor does: %s", async (_, id) => {
    const w = await screenWorld();
    await w.ledger.replaceRules("manual", rules);
    const snapshot = await w.screen();
    const draft = makeRule({
      id: id ?? "draft",
      criteria: { statementContains: "food" },
      actions: { setCategoryId: "c2" },
    });
    const candidate = id ? rules.map((r) => (r.id === id ? draft : r)) : [draft, ...rules];
    const matches = analyzeRules(candidate, snapshot.transactions).find(
      (r) => r.id === draft.id,
    )?.matchIds;
    const out = await w.read(getReference, {
      sections: [],
      preview_rule: {
        ...(id ? { id } : {}),
        criteria: { statement_contains: "food" },
        actions: { set_category_id: "c2" },
      },
    });
    expect(out.preview).toEqual({
      matches: matches?.length,
      transaction_ids: matches,
    });
  });
});

describe("previews and dates the screen cannot ask for", () => {
  it.each([
    { statment_contains: "food" },
    "food",
    { merchant: "Market" },
    { merchant: { op: "contains" } },
    { statement_contains: 5 },
    {},
    null,
  ])("refuses the preview criteria save_rule refuses: %j", async (criteria) => {
    const w = await screenWorld();
    await expect(
      w.read(getReference, { sections: [], preview_rule: { criteria } }),
    ).rejects.toThrow("invalid_input");
  });

  it("previews a rule on a hidden account", async () => {
    const w = await screenWorld([
      makeTransaction({ id: "old", date: "2030-02-02", accountId: "a4" }),
    ]);
    await w.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'a4'").run();
    const out = await w.read(getReference, {
      sections: [],
      preview_rule: { criteria: { account_ids: ["a4"] }, actions: { set_category_id: "c2" } },
    });
    expect(out.preview).toEqual({ matches: 1, transaction_ids: ["old"] });
  });

  it.each(["day", "week", "month", "year"])("refuses a %s pace far ahead", async (kind) => {
    const w = await screenWorld();
    await expect(w.read(getSpending, { pace: kind, date: "2090-12-31" })).rejects.toThrow(
      "invalid_input",
    );
  });
});

describe("accounts shown with hidden ones", () => {
  it("flags a hidden stale account, as the Accounts table does", async () => {
    const w = await screenWorld();
    await w.db.prepare("UPDATE accounts SET hidden = 1 WHERE id = 'a2'").run();
    const out = await w.read(listAccounts, { include_hidden: true });
    expect(out.rows.find((r: { id: string }) => r.id === "a2")).toMatchObject({ stale: true });
  });
});

describe("a broad rule preview", () => {
  it("fits when no sections are asked for", async () => {
    const many = Array.from({ length: 1_100 }, (_, i) =>
      makeTransaction({
        id: `plaid:kiosk-row-with-a-long-bank-id-${String(i).padStart(6, "0")}`,
        date: "2030-02-02",
        merchant: "Kiosk",
      }),
    );
    const w = await screenWorld(many);
    const names = Array.from({ length: 80 }, (_, i) => `k${i}`);
    await w.ledger.upsertCategories(
      names.map((id) => makeCategory({ id, name: `Category ${id}`, group: `Group ${id}` })),
    );
    const out = await w.read(getReference, {
      preview_rule: { criteria: { merchant: { op: "eq", value: "Kiosk" } } },
    });
    expect(out.preview).toMatchObject({ matches: 1_100 });
    expect(out.categories).toBeUndefined();
  });
});

describe("Activity", () => {
  it("shows no amount on a bank sync, as the screen does not", async () => {
    const w = await screenWorld();
    await w.ledger.run(fakeApply, { rows: [{ id: "n1", amount: -500 }] } as never, {
      actor: SYNC_ACTOR,
      sessionId: "run-2",
    });
    const out = await w.read(listChanges, { session: "run-2" });
    expect(out.rows[0].moved_cents).toBeUndefined();
  });

  it("gives the amount each change shows", async () => {
    const w = await screenWorld();
    const done = await w.call("update_transactions", {
      ids: ["t1", "t2"],
      set: { category: "c2" },
    });
    expect(done.ok ? "" : done.error.message).toBe("");
    const [batch] = await w.batches();
    const moved = batch ? movedCents(batch) : null;
    expect(moved).not.toBeNull();
    const out = await w.read(listChanges, {});
    expect(out.rows[0].moved_cents).toBe(moved);
  });

  it("lists every match of a rule, as Show all does", async () => {
    const many = Array.from({ length: 130 }, (_, i) =>
      makeTransaction({ id: `bulk-${i}`, date: "2030-02-02", merchant: "Kiosk" }),
    );
    const w = await screenWorld(many);
    const out = await w.read(getReference, {
      sections: [],
      preview_rule: {
        criteria: { merchant: { op: "eq", value: "Kiosk" } },
        actions: { set_category_id: "c2" },
      },
    });
    expect(out.preview.transaction_ids).toHaveLength(130);
  });

  it("gives the counts a sync run shows", async () => {
    const w = await screenWorld();
    await w.ledger.run(fakeApply, { rows: [{ id: "n1", amount: -500 }] } as never, {
      actor: SYNC_ACTOR,
      sessionId: "run-1",
    });
    await w.ledger.run(fakeApply, { rows: [{ id: "n2", amount: -700 }] } as never, {
      actor: SYNC_ACTOR,
      sessionId: "run-1",
    });
    await w.ledger.replaceRules("manual", [
      makeRule({
        id: "r7",
        criteria: { merchant: { op: "contains", value: "market" } },
        actions: { setCategoryId: "c2" },
      }),
    ]);
    await w.ledger.applyRuleToExisting(null, TODAY, { sessionId: "run-1" });
    const { batches } = await w.ledger.changes(null, 10, { sessionId: "run-1" });
    expect(batches.some((b) => b.actor.kind !== "sync")).toBe(true);
    const counts = runCounts(batches.filter((b) => b.actor.kind === "sync"));
    expect(counts.added).toBe(2);
    const out = await w.read(listChanges, { session: "run-1" });
    const synced = out.rows.filter((r: { actor: { kind: string } }) => r.actor.kind === "sync");
    for (const row of synced) expect(row.sync_counts).toEqual(counts);
  });
});
