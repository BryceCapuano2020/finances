import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { category, stream, tx } from "../insights/testkit.ts";
import { formatPercent } from "../money.ts";
import { cashFlowViews, incomeSharePercent } from "./cash-flow.ts";

const snapshot = ledger({
  asOf: "2026-12-15",
  categories: [
    category({ id: "dining", group: "Food", variability: "flexible" }),
    category({ id: "pay", kind: "income", group: "Income" }),
  ],
  transactions: [
    tx({
      id: "p1",
      amountCents: 500050,
      categoryId: "pay",
      date: "2026-12-01",
      merchant: "Employer",
    }),
    spend("d1", "2026-12-02", 12049, "dining"),
    spend("d2", "2026-12-03", 25050, "dining"),
  ],
});

describe("cashFlowViews", () => {
  const views = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15");

  it("gives every chart link its own amount and share of income", () => {
    const { chart } = views.soFar;
    const food = chart.links.find((l) => l.target === "group:Food");
    expect(food?.shownCents).toBe(37100);
    expect(food?.sharePercent).toBe(7);
    const saved = chart.links.find((l) => l.target === "saved");
    expect(saved?.shownCents).toBe(463000);
    expect(saved?.sharePercent).toBe(93);
  });

  it("shows landed figures on So far links while an expected paycheck is still ahead", () => {
    const ahead = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 300000, categoryId: "pay", date: "2026-12-01" }),
        spend("d1", "2026-12-02", 50000, "dining"),
      ],
      recurring: [
        stream({
          id: "s1",
          merchant: "Employer",
          amountCents: 300000,
          categoryId: "pay",
          nextDate: "2026-12-20",
        }),
      ],
    });
    const { soFar } = cashFlowViews(ahead, "2026-12-01", "2026-12-31", "2026-12-15");
    const into = soFar.chart.links.filter((l) => l.target === "group:Food" || l.target === "saved");
    expect(soFar.headline.incomeCents).toBe(300000);
    expect(into.reduce((t, l) => t + l.shownCents, 0)).toBe(300000);
    const fromPay = soFar.chart.links.filter((l) => l.source === "inc:pay");
    expect(fromPay.reduce((t, l) => t + l.shownCents, 0)).toBe(300000);
  });

  it("draws no hub for one income node", () => {
    expect(views.soFar.chart.nodes.some((n) => n.kind === "hub")).toBe(false);
  });

  it("rounds the headline once from exact cents", () => {
    const { headline } = views.soFar;
    expect(headline.incomeCents).toBe(500100);
    expect(headline.spentCents).toBe(37100);
    expect(headline.savedCents).toBe(463000);
    expect(headline.ratePercent).toBe(93);
  });

  it("shows the headline figures the chart nodes show", () => {
    const { headline, nodes } = views.soFar;
    const sum = (kind: string) =>
      nodes.filter((n) => n.kind === kind).reduce((t, n) => t + n.valueCents, 0);
    expect(sum("income")).toBe(headline.incomeCents);
    expect(sum("group")).toBe(headline.spentCents);
    expect(nodes.find((n) => n.kind === "saved")?.valueCents).toBe(headline.savedCents);
  });

  it("keeps the money in total off the chart as a second figure", () => {
    expect(views.soFar.nodes.find((n) => n.kind === "hub")?.showValue).toBe(false);
  });

  it("projected mode headline matches its own nodes", () => {
    const { headline, nodes } = views.projected;
    const spent = nodes.filter((n) => n.kind === "group").reduce((t, n) => t + n.valueCents, 0);
    expect(spent).toBe(headline.spentCents);
    expect(headline.spentCents).toBeGreaterThanOrEqual(views.soFar.headline.spentCents);
  });

  it("has no rate without income", () => {
    const none = cashFlowViews(
      ledger({ asOf: "2026-12-15" }),
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    );
    expect(none.soFar.headline.ratePercent).toBeNull();
  });
});

describe("cashFlowViews expected income", () => {
  const due = ledger({
    ...snapshot,
    recurring: [
      stream({
        id: "s-pay",
        categoryId: "pay",
        merchant: "Employer",
        amountCents: 500050,
        lastDate: "2026-12-01",
        nextDate: "2026-12-20",
      }),
    ],
  });
  const views = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");

  it("so far keeps the paycheck still due on the income node", () => {
    const node = views.soFar.nodes.find((n) => n.kind === "income");
    expect(node?.projectedCents).toBe(500100);
    expect(node?.valueCents).toBe(1000100);
  });

  it("so far panel Received counts only the landed income", () => {
    const node = views.soFar.nodes.find((n) => n.kind === "income");
    expect(node?.panelCents).toBe(node?.landedCents);
    expect(views.projected.nodes.find((n) => n.kind === "income")?.panelCents).toBe(1000100);
  });

  it("so far gives the landed part of the income node", () => {
    const node = views.soFar.nodes.find((n) => n.kind === "income");
    expect(node?.landedCents).toBe(500100);
    const saved = views.soFar.nodes.find((n) => n.kind === "saved");
    expect(saved?.landedCents).toBe(views.soFar.headline.savedCents);
  });

  it("so far headline counts only income that landed", () => {
    expect(views.soFar.headline.incomeCents).toBe(500100);
  });
});

describe("cashFlowViews So far labels", () => {
  const due = ledger({
    ...snapshot,
    recurring: [
      stream({
        id: "s-pay",
        categoryId: "pay",
        merchant: "Employer",
        amountCents: 500050,
        lastDate: "2026-12-01",
        nextDate: "2026-12-20",
      }),
    ],
  });
  const { soFar } = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");
  const shown = (kind: string) =>
    soFar.nodes.filter((n) => n.kind === kind).map((n) => n.landedCents);

  it("every labelled figure equals the headline", () => {
    expect(shown("income")).toEqual([soFar.headline.incomeCents]);
    expect(shown("saved")).toEqual([soFar.headline.savedCents]);
    expect(shown("hub")).toEqual([soFar.headline.incomeCents]);
  });

  it("keeps the expected part drawn and named", () => {
    const income = soFar.nodes.find((n) => n.kind === "income");
    expect(income?.projectedCents).toBe(500100);
  });

  it("does not hide From savings when only the expected paycheck covers spending", () => {
    const short = ledger({
      ...due,
      transactions: [
        tx({ id: "p1", amountCents: 10000, categoryId: "pay", date: "2026-12-01" }),
        spend("d1", "2026-12-02", 50000, "dining"),
      ],
    });
    const view = cashFlowViews(short, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    expect(view.nodes.find((n) => n.kind === "fromSavings")?.landedCents).toBe(40000);
    expect(view.nodes.find((n) => n.kind === "saved")).toBeUndefined();
    expect(view.nodes.find((n) => n.kind === "income")?.projectedCents).toBe(0);
  });

  it("gives each node the figures its panel shows", () => {
    const { nodes } = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    const dining = nodes.find((n) => n.id === "cat:dining");
    expect(dining?.panelCents).toBe(dining?.valueCents);
    expect(dining?.usualCents).toBeNull();
  });

  it("negates a net-in node for its panel and hides a usual equal to the average", () => {
    const refund = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 500000, categoryId: "pay", date: "2026-12-01" }),
        tx({ id: "r1", amountCents: 8000, categoryId: "dining", date: "2026-12-02" }),
      ],
    });
    const net = cashFlowViews(refund, "2026-12-01", "2026-12-31", "2026-12-15").soFar.nodes.find(
      (n) => n.kind === "netIn",
    );
    expect(net?.valueCents).toBe(8000);
    expect(net?.panelCents).toBe(-8000);
  });
});

describe("incomeSharePercent", () => {
  it.each([
    [250, 10000, 3],
    [-250, 10000, -3],
    [240, 10000, 2],
    [-260, 10000, -3],
    [0, 10000, 0],
    [37100, 500100, 7],
    [500, 0, null],
    [500, -100, null],
  ])("%i of %i income is %s", (cents, income, percent) => {
    expect(incomeSharePercent(cents, income)).toBe(percent);
  });

  it("rounds half away from zero as formatPercent does", () => {
    for (let cents = -1000; cents <= 1000; cents += 25) {
      if (cents > -100 && cents < 0) continue;
      expect(`${incomeSharePercent(cents, 20000)}%`).toBe(formatPercent(cents / 20000, 0));
    }
  });
});

describe("cashFlowViews chart sizes", () => {
  const refund = ledger({
    asOf: "2026-12-15",
    categories: [
      category({ id: "dining", group: "Food", variability: "flexible" }),
      category({ id: "rent", group: "Home", variability: "fixed" }),
      category({ id: "pay", kind: "income", group: "Income" }),
      category({ id: "side", kind: "income", group: "Income" }),
    ],
    transactions: [
      tx({ id: "p1", amountCents: 600000, categoryId: "pay", date: "2026-12-01" }),
      tx({ id: "p2", amountCents: 200000, categoryId: "side", date: "2026-12-01" }),
      tx({ id: "r1", amountCents: 20000, categoryId: "dining", date: "2026-12-02" }),
      spend("h1", "2026-12-03", 400000, "rent"),
    ],
  });
  const { soFar } = cashFlowViews(refund, "2026-12-01", "2026-12-31", "2026-12-15");
  const chartNode = (id: string) => soFar.chart.nodes.find((n) => n.id === id);
  const node = (id: string) => soFar.nodes.find((n) => n.id === id);

  it("sizes each node as a share of the hub", () => {
    expect(chartNode("hub")?.share).toBe(1);
    expect(chartNode("group:Home")?.share).toBeCloseTo(400000 / 820000, 12);
    expect(chartNode("in:dining")?.share).toBeCloseTo(20000 / 820000, 12);
  });

  it("sizes each link as a share of the hub", () => {
    const home = soFar.chart.links.find((l) => l.target === "group:Home");
    expect(home?.share).toBeCloseTo(400000 / 820000, 12);
  });

  it("gives a net-in node its share of income from the money that came in", () => {
    expect(node("in:dining")?.sharePercent).toBe(3);
    expect(node("group:Home")?.sharePercent).toBe(50);
  });

  it("sizes nodes on what the groups add up to without a hub", () => {
    const { chart } = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    const groups = chart.nodes.filter((n) => n.col === 2);
    const total = groups.reduce((t, n) => t + n.share, 0);
    expect(total).toBeCloseTo(1, 12);
    expect(chart.nodes.find((n) => n.id === "group:Food")?.share).toBeCloseTo(37100 / 500100, 12);
  });

  it("gives every node a zero share when there is nothing to size against", () => {
    const none = cashFlowViews(
      ledger({ asOf: "2026-12-15" }),
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    );
    expect(none.soFar.chart.nodes.every((n) => n.share === 0)).toBe(true);
  });

  it("has no share of income without income", () => {
    const spendOnly = ledger({
      asOf: "2026-12-15",
      categories: [category({ id: "dining", group: "Food", variability: "flexible" })],
      transactions: [spend("d1", "2026-12-02", 5000, "dining")],
    });
    const view = cashFlowViews(spendOnly, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    expect(view.nodes.every((n) => n.sharePercent === null)).toBe(true);
  });
});

describe("cashFlowViews projected fill", () => {
  const due = ledger({
    ...snapshot,
    recurring: [
      stream({
        id: "s-pay",
        categoryId: "pay",
        merchant: "Employer",
        amountCents: 500050,
        lastDate: "2026-12-01",
        nextDate: "2026-12-20",
      }),
    ],
  });
  const { soFar } = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");

  it("fills the expected part of the income node", () => {
    const income = soFar.nodes.find((n) => n.kind === "income");
    expect(income?.projectedFill).toBeCloseTo(500100 / 1000100, 12);
  });

  it("fills the part of Saved that has not landed, in both modes", () => {
    const views = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");
    for (const mode of ["soFar", "projected"] as const) {
      const saved = views[mode].nodes.find((n) => n.kind === "saved");
      // $9,630 is drawn and $4,630 of it is in hand.
      expect(saved).toMatchObject({ valueCents: 963000, projectedCents: 500000 });
      expect(saved?.projectedFill).toBeCloseTo(500000 / 963000, 12);
    }
  });

  it("fills all of Saved when what has landed is short", () => {
    const short = ledger({ ...due, transactions: [spend("d1", "2026-12-02", 12049, "dining")] });
    const { projected } = cashFlowViews(short, "2026-12-01", "2026-12-31", "2026-12-15");
    expect(projected.nodes.find((n) => n.kind === "saved")?.projectedFill).toBe(1);
  });

  it("fills nothing on a node with nothing expected", () => {
    expect(soFar.nodes.find((n) => n.id === "group:Food")?.projectedFill).toBe(0);
  });

  it("shares income by the landed figure so far and the drawn figure projected", () => {
    const views = cashFlowViews(due, "2026-12-01", "2026-12-31", "2026-12-15");
    const income = (mode: "soFar" | "projected") =>
      views[mode].nodes.find((n) => n.kind === "income")?.sharePercent;
    expect(income("soFar")).toBe(100);
    expect(income("projected")).toBe(100);
    expect(views.soFar.nodes.find((n) => n.kind === "saved")?.sharePercent).toBe(93);
  });
});

describe("cashFlowViews usual by today", () => {
  const demo = demoSnapshot();
  for (const month of ["2026-12", "2026-11"]) {
    const views = cashFlowViews(demo, `${month}-01`, `${month}-31`, DEMO_TODAY);
    for (const mode of ["soFar", "projected"] as const) {
      it(`is null when it equals the average, ${month} ${mode}`, () => {
        for (const n of views[mode].nodes.filter((x) => x.kind !== "hub")) {
          if (n.usualCents !== null) expect(n.usualCents, n.id).not.toBe(n.avgCents);
        }
      });
    }
  }

  it("keeps the change on the usual even when the usual is hidden", () => {
    const views = cashFlowViews(demo, "2026-11-01", "2026-11-30", DEMO_TODAY);
    const housing = views.soFar.nodes.find((n) => n.id === "group:Housing");
    expect(housing?.usualCents).toBeNull();
    expect(housing?.hasUsual).toBe(true);
    expect(housing?.compareCents).toBe(housing?.avgCents);
    expect(housing?.changeCents).not.toBeNull();
  });
});

describe("cashFlowViews change matches the figures beside it", () => {
  const demo = demoSnapshot();
  for (const month of ["2026-12", "2026-11"]) {
    it(`is the shown value minus the shown compare, ${month}`, () => {
      const views = cashFlowViews(demo, `${month}-01`, `${month}-31`, DEMO_TODAY);
      const compared = views.soFar.nodes.filter(
        (n) => n.changeCents !== null && n.compareCents !== null && n.kind !== "netIn",
      );
      expect(compared.length).toBeGreaterThan(0);
      for (const n of compared) {
        if (n.changeCents === null || n.compareCents === null) continue;
        expect(n.changeCents, n.id).toBe(n.valueCents - n.compareCents);
      }
    });
  }
});

describe("cashFlowViews whole dollars add up", () => {
  const two = ledger({
    asOf: "2026-12-15",
    categories: [
      category({ id: "dining", group: "Food", variability: "flexible" }),
      category({ id: "fun", group: "Fun", variability: "flexible" }),
      category({ id: "pay", kind: "income", group: "Income" }),
    ],
    transactions: [
      tx({ id: "p1", amountCents: 500000, categoryId: "pay", date: "2026-12-01" }),
      spend("d1", "2026-12-02", 1250, "dining"),
      spend("f1", "2026-12-03", 1250, "fun"),
    ],
  });

  it("makes the group rows add up to the Spent headline", () => {
    const { headline, nodes } = cashFlowViews(two, "2026-12-01", "2026-12-31", "2026-12-15").soFar;
    const groups = nodes.filter((n) => n.kind === "group");
    expect(groups.reduce((t, n) => t + n.valueCents, 0)).toBe(headline.spentCents);
    expect(groups.reduce((t, n) => t + n.landedCents, 0)).toBe(headline.spentCents);
  });
});

describe("cashFlowViews spent row", () => {
  const withNetIn = ledger({
    asOf: "2026-12-15",
    categories: [
      category({ id: "dining", group: "Food", variability: "flexible" }),
      category({ id: "fun", group: "Fun", variability: "flexible" }),
      category({ id: "travel", group: "Travel", variability: "flexible" }),
      category({ id: "pay", kind: "income", group: "Income" }),
    ],
    transactions: [
      tx({ id: "p1", amountCents: 500000, categoryId: "pay", date: "2026-12-01" }),
      spend("d1", "2026-12-02", 12050, "dining"),
      spend("f1", "2026-12-03", 8575, "fun"),
      spend("t1", "2026-12-04", 3025, "travel"),
      tx({ id: "r1", amountCents: 10050, categoryId: "travel", date: "2026-12-05" }),
    ],
  });
  const views = cashFlowViews(withNetIn, "2026-12-01", "2026-12-31", "2026-12-15");

  for (const mode of ["soFar", "projected"] as const) {
    it(`${mode}: group rows minus net-in rows equal Spent`, () => {
      const { headline, nodes } = views[mode];
      const total = (kind: string) =>
        nodes.filter((n) => n.kind === kind).reduce((t, n) => t + n.valueCents, 0);
      expect(nodes.some((n) => n.kind === "netIn")).toBe(true);
      expect(total("group") - total("netIn")).toBe(headline.spentCents);
    });

    it(`${mode}: has a spent node with the headline value`, () => {
      const { headline, nodes } = views[mode];
      const spent = nodes.filter((n) => n.kind === "spent");
      expect(spent).toHaveLength(1);
      expect(spent[0]?.valueCents).toBe(headline.spentCents);
      expect(spent[0]?.landedCents).toBe(headline.spentCents);
    });

    it(`${mode}: keeps the spent row out of the chart`, () => {
      expect(views[mode].chart.nodes.some((n) => n.kind === "spent")).toBe(false);
    });
  }
});

describe("cashFlowViews spent row edge cases", () => {
  it("adds no spent row when nothing is spent", () => {
    const none = cashFlowViews(
      ledger({ asOf: "2026-12-15" }),
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    );
    expect(none.soFar.nodes.some((n) => n.kind === "spent")).toBe(false);
  });

  it("keeps the spent row equal to the headline in exact cents", () => {
    const { soFar } = cashFlowViews(snapshot, "2026-12-01", "2026-12-31", "2026-12-15", {
      whole: false,
    });
    expect(soFar.nodes.find((n) => n.kind === "spent")?.valueCents).toBe(soFar.headline.spentCents);
  });
});

describe("cashFlowViews a loss", () => {
  const short = ledger({
    asOf: "2026-12-15",
    categories: [
      category({ id: "dining", group: "Food", variability: "flexible" }),
      category({ id: "pay", kind: "income", group: "Income" }),
    ],
    transactions: [
      tx({ id: "p1", amountCents: 100_000, categoryId: "pay", date: "2026-12-01" }),
      spend("d1", "2026-12-02", 150_000, "dining"),
    ],
  });
  const views = cashFlowViews(short, "2026-12-01", "2026-12-31", "2026-12-15");

  it("is named From savings and shows the plain amount", () => {
    for (const { headline, saved } of [views.soFar, views.projected]) {
      expect(saved.label).toBe("From savings");
      expect(saved.amountCents).toBe(-headline.savedCents);
      expect(saved.amountCents).toBeGreaterThan(0);
    }
    expect(views.soFar.saved.amountCents).toBe(50_000);
  });

  it("is named Saved when money is left", () => {
    const { headline, saved } = cashFlowViews(
      snapshot,
      "2026-12-01",
      "2026-12-31",
      "2026-12-15",
    ).soFar;
    expect(saved).toEqual({ label: "Saved", amountCents: headline.savedCents });
  });

  it("splits From savings across the ribbons when the hub is dropped", () => {
    const groups = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "rent", group: "Home" }),
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "fun", group: "Fun", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 100_000, categoryId: "pay", date: "2026-12-01" }),
        spend("r1", "2026-12-02", 150_000, "rent"),
        spend("d1", "2026-12-02", 60_000, "dining"),
        spend("f1", "2026-12-02", 40_000, "fun"),
      ],
    });
    const { soFar } = cashFlowViews(groups, "2026-12-01", "2026-12-31", "2026-12-15");
    const ribbons = soFar.chart.links.filter((l) => l.source === "fromSavings");
    expect(ribbons.map((l) => l.shownCents)).toEqual([50_000, 60_000, 40_000]);
  });

  it("shows a ribbon that is a group's only source as the group's figure", () => {
    const cents = ledger({
      asOf: "2026-12-15",
      categories: [
        category({ id: "rent", group: "Home" }),
        category({ id: "dining", group: "Food", variability: "flexible" }),
        category({ id: "pay", kind: "income", group: "Income" }),
      ],
      transactions: [
        tx({ id: "p1", amountCents: 100_040, categoryId: "pay", date: "2026-12-01" }),
        spend("r1", "2026-12-02", 150_060, "rent"),
        spend("d1", "2026-12-02", 60_045, "dining"),
      ],
    });
    const { soFar } = cashFlowViews(cents, "2026-12-01", "2026-12-31", "2026-12-15");
    const ribbons = soFar.chart.links.filter((l) => l.source === "fromSavings");
    expect(ribbons.map((l) => l.shownCents)).toEqual([50_100, 60_000]);
    expect(soFar.saved.amountCents).toBe(110_100);
  });
});
