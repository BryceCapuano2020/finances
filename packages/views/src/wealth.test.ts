import { DEMO_TODAY, demoSnapshot, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { account } from "./account.ts";
import { wealth } from "./wealth.ts";

type Any = Record<string, any>;

const open = (change: (s: Snapshot) => Snapshot = (s) => s) => ({
  snapshot: change(demoSnapshot()),
  today: DEMO_TODAY,
});

const show = (context = open(), params: Any = {}) =>
  wealth(context, { demo: true, ...params }) as Any;

const rows = (v: Any) => v.groups.flatMap((g: Any) => g.rows);

const hide = (id: string) => (s: Snapshot) => ({
  ...s,
  accounts: s.accounts.map((a) => (a.id === id ? { ...a, hidden: true } : a)),
});

describe("wealth", () => {
  it("lists open accounts by type with a total and no minus on a debt", () => {
    const view = show();
    expect(view.groups.map((g: Any) => g.title)).toEqual([
      "Cash",
      "Investments",
      "Credit cards",
      "Loans",
    ]);
    const debts = view.groups
      .slice(2)
      .flatMap((g: Any) => [g.total, ...g.rows.map((r: Any) => r.balance)]);
    expect(debts.filter((t: string) => t.includes("-"))).toEqual([]);
    expect(rows(view).map((r: Any) => r.id)).not.toContain("monarch:history-1");
  });

  it("hides a hidden account until it is asked for, and leaves it out of the total", () => {
    const before = show();
    const hidden = show(open(hide("savings")));
    expect(hidden.hidden).toEqual({ count: 1, shown: false });
    expect(rows(hidden).map((r: Any) => r.id)).not.toContain("savings");
    const shown = show(open(hide("savings")), { showHidden: true });
    expect(rows(shown).find((r: Any) => r.id === "savings").hidden).toBe(true);
    expect(shown.groups[0].total).toBe(hidden.groups[0].total);
    expect(shown.groups[0].total).not.toBe(before.groups[0].total);
  });

  it("has no total for a group of only hidden rows", () => {
    const view = show(open(hide("auto")), { showHidden: true });
    expect(view.groups.find((g: Any) => g.title === "Loans").total).toBeNull();
  });

  it("marks a card whose bank needs a sign in as stale", () => {
    const view = show();
    expect(rows(view).find((r: Any) => r.id === "card1").age.stale).toBe(true);
    expect(rows(view).find((r: Any) => r.id === "checking").age.stale).toBe(false);
    expect(view.stale.label).toMatch(/accounts? stale/);
  });

  it("draws the line and the bands with a row of text for every day", () => {
    const view = show(open(), { range: "1M" });
    expect(view.chart.days).toHaveLength(31);
    expect(view.chart.net).toHaveLength(31);
    expect(view.chart.days[30].values).toHaveLength(view.chart.columns.length);
    expect(view.chart.days[30].values.at(-1)).toBe(view.netWorth.value);
    expect(view.chart.days.at(-1).short).toEqual(["$56.8K", "$119.6K", "$8.6K", "$167.8K"]);
    expect(view.investments.chart.tips.at(-1)).toMatchObject({
      value: "$119,600",
      reference: "$120,726",
      short: "$119.6K",
      shortReference: "$120.7K",
    });
    expect(view.table.rows).toHaveLength(31);
  });

  it("asks for what web loads and nothing in demo", () => {
    expect(show().reads).toEqual([]);
    const live = wealth(open(), { investmentRange: "ALL" }) as Any;
    expect(live.reads.map((r: Any) => r.key)).toEqual([
      "netWorth",
      "history",
      "banks",
      "logos",
      "investments",
    ]);
    expect(live.reads[0].path).toContain("backfill=1&accounts=1");
  });

  it("draws nothing to compare and keeps the figure while history has not arrived", () => {
    const view = wealth(open(), {}) as Any;
    expect(view.netWorth.value).toBe(show().netWorth.value);
    expect(view.investments).toBeNull();
    expect(rows(view).every((r: Any) => r.spark.length === 0)).toBe(true);
  });

  it("shows returns only while every investment account is up to date", () => {
    const labels = (v: Any) => v.investments.tiles.map((t: Any) => t.label);
    expect(labels(show())).toEqual([
      "Portfolio value",
      "Return",
      "SPY return",
      "Market change",
      "Net contributions",
    ]);
    const old = open((s) => ({
      ...s,
      accounts: s.accounts.map((a) =>
        a.id === "ira"
          ? { ...a, updatedAt: "2026-11-01T00:00:00Z", source: "monarch" as const }
          : a,
      ),
    }));
    expect(labels(show(old))).toEqual(["Portfolio value"]);
  });
});

describe("account", () => {
  const page = (id: string, params: Any = {}, context = open()) =>
    account(context, { id, demo: true, ...params }) as Any;

  it("shows the latest ten rows of a bank account with its facts", () => {
    const view = page("checking").account;
    expect(view.type).toBe("Cash");
    expect(view.institution).toBe("Example Bank");
    expect(view.spark.length).toBeGreaterThan(1);
    expect(view.days.flatMap((d: Any) => d.rows).length).toBeLessThanOrEqual(10);
    expect(view.holdings).toEqual([]);
    expect(view.history).toEqual([]);
  });

  it("lists every row for All transactions", () => {
    const some = page("checking").account.days.flatMap((d: Any) => d.rows).length;
    const all = page("checking", { all: true }).account.days.flatMap((d: Any) => d.rows).length;
    expect(all).toBeGreaterThan(some);
  });

  it("shows holdings on an investment account", () => {
    expect(page("brokerage").account.holdings.length).toBeGreaterThan(0);
  });

  it("never shows one account the history of another", () => {
    const batch = {
      id: "b1",
      at: "2026-12-09T10:00:00Z",
      actor: { kind: "user" },
      rows: [{ entity: "account", entityId: "checking", field: "hidden", before: 0, after: 1 }],
    };
    const data = { "changes-checking": JSON.stringify({ batches: [batch] }) };
    const history = (id: string) => (account(open(), { id, data }) as Any).account.history;
    expect(history("checking")).toHaveLength(1);
    expect(history("savings")).toBeNull();
  });

  it("keeps a failed load out of demo", () => {
    const view = wealth(open(), {
      demo: true,
      data: { investmentsError: "Can't load" },
    }) as Any;
    expect(view.investments.error).toBeNull();
  });

  it("speaks each chart in shown dollars with dates", () => {
    const view = show();
    const card = rows(view).find((r: Any) => r.id === "card1");
    expect(card.sparkLabel).toBe("Balance, Sep 11 $2,483 to Dec 9 $1,840");
    expect(view.chart.spoken).toMatch(
      /^Net worth by cash, investments and debt over 1Y, .+, 2025 \$[\d,]+ to Dec 10, 2026 \$167,785$/,
    );
    expect(view.investments.chart.spoken).toMatch(
      /^Portfolio vs SPY, same contributions, .+ \$[\d,]+ to .+ \$[\d,]+, SPY \$[\d,]+ to \$[\d,]+$/,
    );
    const page = account(open(), { id: "card1", demo: true }) as Any;
    expect(page.account.sparkLabel).toBe(card.sparkLabel);
  });

  it("keeps the minus only where the screen shows it", () => {
    const data = {
      history: JSON.stringify(
        ["2026-12-01", "2026-12-02", "2026-12-03"].map((date) => ({
          accountId: "checking",
          date,
          balanceCents: -5_000,
        })),
      ),
    };
    const checking = rows(show(open(), { demo: false, data })).find(
      (r: Any) => r.id === "checking",
    );
    expect(checking.sparkLabel).toBe("Balance, Dec 1 -$50 to Dec 10 $14,800");
  });

  it("is empty for a closed or unknown account", () => {
    expect(page("monarch:history-1").account).toBeNull();
    expect(page("nobody").account).toBeNull();
  });
});
