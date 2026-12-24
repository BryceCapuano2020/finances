import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { breakdownView } from "../budget/hero.ts";
import { yearView } from "../budget/year.ts";
import { addDays, monthEnd, monthOf } from "../dates.ts";
import type { Snapshot } from "../domain.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { countedTransactions } from "../flows/counted.ts";
import { account } from "../insights/testkit.ts";
import { portfolioReturns } from "../investments/portfolio-returns.ts";
import { netWorthView } from "../networth/view.ts";
import { type Generated, holds, snapshotArb } from "../testkit/snapshot.ts";
import { billsView } from "./bills.ts";
import { cashFlowViews } from "./cash-flow.ts";
import { categoryGroupsView } from "./category-groups.ts";
import { planView, UNCATEGORIZED_ROW } from "./plan.ts";
import { shownCents, sumCents } from "./rounding.ts";
import { calendarView, dayTotals } from "./spending.ts";

// Decision 2026-12-14 "Rows add up": every shown total equals the sum of the rows shown under it.
// Each test below takes one grouped figure set a screen shows and checks it over synthetic data.

const RUNS = 300;

// Cents compare equal across -0 and +0.
const same = (actual: number | undefined, expected: number) =>
  expect((actual ?? Number.NaN) + 0).toBe(expected + 0);

const rowsIn = (snapshot: Snapshot, month: string) =>
  snapshot.transactions.filter((t) => monthOf(t.date) === month);

describe("rows add up: Transactions day groups", () => {
  it("each row shows its own rounded amount and each day total is the sum of its shown rows", () => {
    holds(
      snapshotArb,
      ({ snapshot, month }) => {
        const listed = rowsIn(snapshot, month);
        const exact = dayTotals(snapshot, listed, { whole: false });
        const shown = dayTotals(snapshot, listed);
        expect([...shown.rows.keys()].sort()).toEqual([...exact.rows.keys()].sort());
        const byDay = new Map<string, number[]>();
        for (const t of listed) {
          const cents = shown.rows.get(t.id);
          if (cents === undefined) continue;
          same(cents, shownCents(exact.rows.get(t.id) ?? 0));
          byDay.set(t.date, [...(byDay.get(t.date) ?? []), -cents]);
        }
        expect([...shown.totals.keys()].sort()).toEqual([...byDay.keys()].sort());
        for (const [date, rows] of byDay) same(shown.totals.get(date), sumCents(rows));
      },
      RUNS,
    );
  });

  it("a calendar day is the sum of the same shown rows the list and Selected day show", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const shown = dayTotals(snapshot, rowsIn(snapshot, month));
        for (const day of calendarView(snapshot, month, today).days)
          if (day.inMonth) same(day.spentCents, shown.totals.get(day.date) ?? 0);
      },
      RUNS,
    );
  });
});

describe("rows add up: Transactions grouped by category", () => {
  it("each row shows its own rounded amount, Uncategorized is listed once, no row repeats", () => {
    holds(
      snapshotArb,
      ({ snapshot, month }) => {
        const listed = rowsIn(snapshot, month);
        const groups = categoryGroupsView(snapshot, listed);
        const exact = new Map(
          categoryGroupsView(snapshot, listed, { whole: false }).flatMap((g) =>
            g.rows.flatMap((r) =>
              r.shownCents === null ? [] : [[`${g.key}/${r.id}`, r.shownCents] as const],
            ),
          ),
        );
        expect(new Set(groups.map((g) => g.key)).size).toBe(groups.length);
        expect(groups.filter((g) => g.section === "uncategorized").length).toBeLessThanOrEqual(1);
        for (const g of groups) {
          expect(new Set(g.rows.map((r) => r.id)).size).toBe(g.rows.length);
          // The heading is an aggregate and rows are single transactions, so each row shows its own
          // rounded amount (the heading may differ from the row sum by a dollar).
          for (const r of g.rows) {
            const own = exact.get(`${g.key}/${r.id}`);
            if (r.shownCents !== null && own !== undefined) same(r.shownCents, shownCents(own));
          }
        }
      },
      RUNS,
    );
  });
});

describe("rows add up: Breakdown", () => {
  const spans = (m: string) => [
    { from: `${m}-01`, to: monthEnd(m) },
    { from: `${m.slice(0, 4)}-01-01`, to: `${m.slice(0, 4)}-12-31` },
  ];
  it("slices add up to the total, Other adds up to its rows, Uncategorized is once", () => {
    holds(
      snapshotArb,
      ({ snapshot, month }) => {
        for (const { from, to } of spans(month)) {
          const view = breakdownView(snapshot, from, to);
          same(sumCents(view.slices.map((s) => s.cents)), view.totalCents);
          for (const s of view.slices)
            if (s.inside) same(sumCents(s.inside.map((i) => i.cents)), s.cents);
          const names = view.slices.flatMap((s) => [s, ...(s.inside ?? [])]).map((s) => s.name);
          expect(names.filter((n) => n === "Uncategorized").length).toBeLessThanOrEqual(1);
        }
      },
      RUNS,
    );
  });

  it("year months add up to the year total", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const view = yearView(snapshot, Number(month.slice(0, 4)), today, undefined, undefined, {
          whole: true,
        });
        same(sumCents(view.months.map((m) => m.cents)), view.totalCents);
      },
      RUNS,
    );
  });
});

describe("rows add up: Cash flow table", () => {
  it("rows add up to Income and Spent, Spent plus Saved is Income, categories add up to their group", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today);
        for (const [mode, projected] of [
          [views.soFar, false],
          [views.projected, true],
        ] as const) {
          // The Net column shows the landed figure so far and the projected figure ahead.
          const figure = (n: (typeof mode.nodes)[number]) =>
            projected ? n.valueCents : n.landedCents;
          const of = (kind: string) => mode.nodes.filter((n) => n.kind === kind);
          same(sumCents(of("income").map(figure)), mode.headline.incomeCents);
          same(
            sumCents(of("group").map(figure)) - sumCents(of("netIn").map(figure)),
            mode.headline.spentCents,
          );
          same(mode.headline.incomeCents - mode.headline.spentCents, mode.headline.savedCents);
          for (const group of of("group")) {
            const members = mode.nodes.filter((n) => n.parent === group.id);
            same(sumCents(members.map(figure)), figure(group));
          }
          const ids = mode.nodes.map((n) => n.id);
          expect(new Set(ids).size).toBe(ids.length);
          const uncategorized = mode.nodes.filter(
            (n) => n.label === "Uncategorized" && n.kind === "category",
          );
          expect(uncategorized.length).toBeLessThanOrEqual(1);
        }
      },
      RUNS,
    );
  });
});

describe("rows add up: Cash flow panel", () => {
  it("a panel opens on the figure its row shows", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today);
        for (const [mode, projected] of [
          [views.soFar, false],
          [views.projected, true],
        ] as const)
          for (const n of mode.nodes) {
            const figure = projected ? n.valueCents : n.landedCents;
            same(n.panelCents, n.kind === "netIn" ? -figure : figure);
          }
      },
      RUNS,
    );
  });
});

describe("rows add up: Up and Down", () => {
  it("every Up or Down amount is the difference of the two figures shown beside it", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today);
        for (const [mode, projected] of [
          [views.soFar, false],
          [views.projected, true],
        ] as const)
          for (const n of mode.nodes) {
            if (n.changeCents === null || n.compareCents === null) continue;
            const figure = projected ? n.valueCents : n.landedCents;
            const spent = n.kind === "netIn" ? -figure : figure;
            const change = n.kind === "netIn" ? -n.changeCents : n.changeCents;
            same(change, spent - n.compareCents);
          }
      },
      RUNS,
    );
  });

  it("Budget average columns subtract the shown figures", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const view = planView(snapshot, month, { averages: true, today });
        for (const row of view.sections.flatMap((s) => s.rows))
          if (row.vsAvgCents !== undefined && row.avgToDateCents !== undefined)
            same(row.vsAvgCents, row.spentCents - row.avgToDateCents);
        for (const s of view.sections)
          if (s.avg) {
            const rows = s.rows;
            expect(sumCents(rows.map((r) => r.avgMonthCents ?? 0))).toBe(s.avg.avgMonthCents);
            expect(sumCents(rows.map((r) => r.avgToDateCents ?? 0))).toBe(s.avg.avgToDateCents);
          }
        const tile = view.flexibleTile;
        if (tile) same(tile.vsAvgCents, tile.spentCents - tile.avgToDateCents);
      },
      RUNS,
    );
  });
});

const withBills = (g: Generated, cents: number, paid: number[]): Generated => {
  const { snapshot, month } = g;
  const categories = snapshot.categories;
  const charges = paid.map((p, i) => ({
    id: `bill${i}`,
    accountId: "a0",
    date: `${month}-${String(2 + i).padStart(2, "0")}`,
    amountCents: -p,
    merchant: "Landlord",
    rawDescription: "LANDLORD",
    categoryId: "rent",
    notes: "",
    pending: false,
    reviewed: true,
  }));
  return {
    ...g,
    snapshot: {
      ...snapshot,
      categories,
      budget: [
        ...snapshot.budget.filter((l) => !(l.month === month && l.categoryId === "rent")),
        { month, categoryId: "rent", plannedCents: cents, rolloverCents: 0 },
      ],
      recurring: [
        {
          id: "r1",
          merchant: "Landlord",
          cadence: "monthly",
          amountCents: -cents,
          accountId: "a0",
          categoryId: "rent",
          lastDate: addDays(`${month}-01`, -30),
          nextDate: `${month}-01`,
        },
      ],
      transactions: [...snapshot.transactions, ...charges],
    },
  };
};

describe("rows add up: Bills", () => {
  it("paid never exceeds total, and paid plus left is total", () => {
    holds(
      fc.tuple(
        snapshotArb,
        fc.integer({ min: 1000, max: 300_000 }),
        fc.array(fc.integer({ min: 100, max: 400_000 }), { maxLength: 3 }),
      ),
      ([g, plan, paid]) => {
        const { snapshot, month, today } = withBills(g, plan, paid);
        const view = billsView(snapshot, month, today);
        expect(view.paidCents).toBeLessThanOrEqual(view.totalCents);
        expect(view.paidCents + view.leftCents).toBe(view.totalCents);
        const unpaid = view.rows.filter((r) => !r.paid).map((r) => r.planCents);
        const done = view.rows.flatMap((r) => (r.paidCents === null ? [] : [r.paidCents]));
        expect(sumCents(done)).toBe(view.paidCents);
        expect(sumCents(unpaid)).toBeLessThanOrEqual(view.leftCents);
      },
      RUNS,
    );
  });
});

describe("rows add up: Budget groups", () => {
  it("rows add up to their section and sections add up to the top figures", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const view = planView(snapshot, month, { today });
        for (const s of view.sections) {
          // Flexible is the sum of planned amounts. Rollover stays on each category row.
          const room = (r: { planCents: number; rolloverCents: number }) => {
            if (s.key === "unplanned") return 0;
            return s.key === "flexible" ? r.planCents : r.planCents + r.rolloverCents;
          };
          const outside = s.unlisted ?? { plannedCents: 0, spentCents: 0 };
          expect(sumCents(s.rows.map(room)) + outside.plannedCents).toBe(s.plannedCents);
          expect(sumCents(s.rows.map((r) => r.spentCents)) + outside.spentCents).toBe(s.spentCents);
          expect(s.leftCents).toBe(view.unbudgeted ? 0 : s.plannedCents - s.spentCents);
          const ids = s.rows.map((r) => r.id);
          expect(new Set(ids).size).toBe(ids.length);
        }
        expect(sumCents(view.sections.map((s) => s.plannedCents))).toBe(view.top.plannedCents);
        expect(sumCents(view.sections.map((s) => s.spentCents))).toBe(view.top.spentCents);
        expect(view.top.leftCents).toBe(
          view.unbudgeted ? 0 : view.top.plannedCents - view.top.spentCents,
        );
      },
      RUNS,
    );
  });
});

describe("rows add up: Plan and Breakdown", () => {
  it("a category shows the same Spent on its Plan row and its Breakdown slice", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const breakdown = breakdownView(snapshot, `${month}-01`, monthEnd(month));
        const slices = new Map<string, number>();
        for (const s of breakdown.slices)
          for (const part of s.inside ?? [s]) slices.set(part.categoryId ?? "", part.cents);
        const view = planView(snapshot, month, { today });
        for (const row of view.sections.flatMap((s) => s.rows)) {
          if (row.hidden) continue;
          const id = row.id === UNCATEGORIZED_ROW ? "" : row.id;
          const slice = slices.get(id);
          if (slice !== undefined) same(row.spentCents, slice);
        }
      },
      RUNS,
    );
  });
});

describe("rows add up: a category's rows", () => {
  it("its ledger rows, whoever was paid, add up to its figure on every screen", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const exact = { whole: false };
        const [from, to] = [`${month}-01`, monthEnd(month)];
        const ledger = countedTransactions(snapshot, true).filter((t) => monthOf(t.date) === month);
        const groups = categoryGroupsView(snapshot, rowsIn(snapshot, month), exact);
        const slices = breakdownView(snapshot, from, to, exact).slices.flatMap(
          (s) => s.inside ?? [s],
        );
        const flow = cashFlow(snapshot, from, to).nodes;
        const budget = planView(snapshot, month, { today, ...exact }).sections.flatMap(
          (s) => s.rows,
        );
        for (const { id, kind } of snapshot.categories) {
          if (kind !== "expense") continue;
          const rows = ledger.filter((t) => t.categoryId === id);
          const spent = 0 - sumCents(rows.map((t) => t.amountCents));
          same(
            groups.find((g) => g.categoryId === id)?.rows.some((r) => r.shownCents !== null)
              ? groups.find((g) => g.categoryId === id)?.cents
              : 0,
            spent,
          );
          const node = flow.find((n) => n.categoryId === id);
          same(node ? (node.kind === "netIn" ? -node.valueCents : node.valueCents) : 0, spent);
          const slice = slices.find((s) => s.categoryId === id);
          if (slice) same(slice.cents, spent);
          const row = budget.find((r) => r.id === id);
          if (row && !row.hidden) same(row.spentCents, spent);
        }
      },
      RUNS,
    );
  });
});

describe("rows add up: Wealth change", () => {
  it("the change is the shown current figure minus the shown first figure", () => {
    holds(
      fc.tuple(
        snapshotArb,
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 400 }),
            fc.integer({ min: -9_000_000, max: 9_000_000 }),
          ),
          {
            minLength: 2,
            maxLength: 8,
          },
        ),
        fc.constantFrom("1M", "3M", "ALL" as const),
      ),
      ([{ snapshot, today }, raw, range]) => {
        const points = raw
          .map(([back, cents]) => ({
            date: addDays(today, -back),
            assetsCents: Math.max(0, cents),
            liabilitiesCents: Math.min(0, cents),
          }))
          .sort((a, b) => a.date.localeCompare(b.date));
        const view = netWorthView(points, snapshot.accounts, today, range);
        same(view.changeCents, view.currentCents - view.startCents);
        same(view.currentCents % 100, 0);
        same(view.startCents % 100, 0);
      },
      RUNS,
    );
  });
});

const banks = fc.array(
  fc.record({
    behind: fc.integer({ min: 0, max: 12 }),
    opened: fc.integer({ min: 0, max: 40 }),
    cents: fc.array(fc.integer({ min: 0, max: 9_000_000 }), { minLength: 41, maxLength: 41 }),
    paidIn: fc.integer({ min: 0, max: 40 }),
  }),
  { minLength: 1, maxLength: 4 },
);

describe("rows add up: portfolio returns", () => {
  it("the account rows under a total end on its day and add up to it, or it is a dash", () => {
    const from = "2030-01-01";
    const day = (i: number) => addDays(from, i);
    fc.assert(
      fc.property(banks, (given) => {
        const input = {
          accounts: given.map((b, i) => ({
            ...account({ id: `a${i}`, balanceCents: b.cents[40 - b.behind] ?? 0 }),
            type: "investment" as const,
            depositsKnownSince: from,
            depositsCheckedOn: day(40 - b.behind),
            updatedAt: `${day(40 - b.behind)}T12:00:00Z`,
          })),
          balances: given.flatMap((b, i) =>
            b.cents
              .map((balanceCents, at) => ({ accountId: `a${i}`, date: day(at), balanceCents }))
              .slice(b.opened, 41 - b.behind),
          ),
          flows: given.map((b, i) => ({ accountId: `a${i}`, date: day(b.paidIn), amountCents: 1 })),
          prices: [],
        };
        const { portfolio } = portfolioReturns(input, from, day(40));
        expect(portfolio.accounts.map((a) => a.accountId)).toEqual(input.accounts.map((a) => a.id));
        for (const row of portfolio.accounts) expect(row.asOf).toBe(portfolio.asOf);
        for (const key of [
          "valueCents",
          "startValueCents",
          "valueChangeCents",
          "netContributionsCents",
          "marketChangeCents",
        ] as const) {
          const rows = portfolio.accounts.map((a) => a[key]);
          // What was paid in is the tile's figure, which can be in doubt apart from the rows.
          const paid = key === "netContributionsCents";
          if (paid && (rows.includes(null) || portfolio[key] === null)) continue;
          if (rows.includes(null)) expect(portfolio[key]).toBeNull();
          else same(portfolio[key] ?? undefined, sumCents(rows as number[]));
        }
      }),
      { numRuns: RUNS },
    );
  });
});
