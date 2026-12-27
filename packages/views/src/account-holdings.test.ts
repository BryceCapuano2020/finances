import {
  DEMO_TODAY,
  demoInvestments,
  demoNetWorthByAccount,
  demoSnapshot,
  type Snapshot,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { views } from "./index.ts";

type Shown = Record<string, any>;

const demo = demoSnapshot();

const view = (name: string, params: object, snapshot: Snapshot = demo) =>
  views[name]?.({ snapshot, today: DEMO_TODAY }, { demo: true, ...params }) as Shown;

const page = (id: string, params: object = {}, snapshot: Snapshot = demo) =>
  view("account", { id, ...params }, snapshot).account;

const withAccount = (id: string, over: object): Snapshot => ({
  ...demo,
  accounts: demo.accounts.map((a) => (a.id === id ? { ...a, ...over } : a)),
});

describe("holdings on the account page", () => {
  const holding = (symbol: string, id = "brokerage") =>
    page(id).holdings.find((h: Shown) => h.symbol === symbol);

  const labelled = (row: Shown) =>
    Object.fromEntries(row.figures.map((f: Shown) => [f.label, f.value]));

  it("puts shares, cost and portion behind the row and the gain on it", () => {
    const vti = holding("VTI");
    expect(vti.chip).toEqual({ label: "Gain", value: "$7,600", arrow: "up" });
    expect(labelled(vti)).toEqual({
      Shares: "120",
      Cost: "$30,400",
      Gain: "25.0%",
      Portion: "62%",
    });
  });

  const odd = (symbol: string, over: object) => {
    const held = demo.holdings.find((h) => h.symbol === "BND") as Snapshot["holdings"][number];
    const holdings = [...demo.holdings, { ...held, symbol, ...over }];
    return page("brokerage", {}, { ...demo, holdings }).holdings.find(
      (h: Shown) => h.symbol === symbol,
    );
  };

  it("points the gain percent behind the row the way the loss goes", () => {
    const percent = (symbol: string) =>
      holding(symbol).figures.find((f: Shown) => f.label === "Gain");
    expect(percent("BND")).toEqual({ label: "Gain", value: "7.1%", arrow: "down" });
    expect(percent("VTI")).toEqual({ label: "Gain", value: "25.0%", arrow: "up" });
  });

  it("hides a cost and says a dash for a gain that is not known", () => {
    expect(holding("VXUS").chip).toEqual({ label: "Gain", value: "-", arrow: null });
    expect(Object.keys(labelled(holding("VXUS")))).toEqual(["Shares", "Portion"]);
  });

  it("reads an unnamed holding with no value", () => {
    const row = odd("Unnamed holding", { quantity: 10, valueCents: null, costBasisCents: 5_000 });
    expect(row).toMatchObject({ value: "-", chip: { value: "-", arrow: null } });
    expect(labelled(row)).toEqual({ Shares: "10", Portion: "-" });
  });

  it("reads a short position with no gain and no cost", () => {
    const row = odd("SHRT", { quantity: -5, valueCents: -50_000, costBasisCents: 40_000 });
    expect(row).toMatchObject({ value: "-$500", chip: { value: "-", arrow: null } });
    expect(labelled(row)).toMatchObject({ Shares: "-5" });
    expect(labelled(row)).not.toHaveProperty("Cost");
  });

  it("reads a foreign holding the bank gives no dollars for", () => {
    const row = odd("ASML.AS", { quantity: 3, valueCents: null, costBasisCents: null });
    expect(row).toMatchObject({ value: "-", chip: { value: "-", arrow: null } });
    expect(labelled(row)).toEqual({ Shares: "3", Portion: "-" });
  });

  it("gives the cash row a portion and no gain", () => {
    expect(holding("Cash and other", "ira").chip).toBeNull();
    expect(Object.keys(labelled(holding("Cash and other", "ira")))).toEqual(["Portion"]);
  });

  it("says a dash for a count and value that are not known", () => {
    const holdings = demo.holdings.map((h) =>
      h.symbol === "BND" ? { ...h, valueCents: null, quantity: null } : h,
    );
    const row = page("brokerage", {}, { ...demo, holdings }).holdings.find(
      (h: Shown) => h.symbol === "BND",
    );
    expect(row).toMatchObject({ value: "-", chip: { value: "-" } });
    expect(labelled(row)).toMatchObject({ Shares: "-", Portion: "-" });
  });

  it("dates holdings the bank no longer sends", () => {
    const old = withAccount("brokerage", {
      holdingsMissed: "old" as const,
      holdingsReadOn: "2026-11-02",
    });
    expect(page("brokerage", {}, old).holdingsNote).toBe("As of Nov 2");
    expect(page("brokerage").holdingsNote).toBeNull();
  });
});

describe("returns on the account page", () => {
  it("gives four figures over the chosen range", () => {
    const { returns } = page("brokerage", { returnsRange: "3Y" });
    expect(returns.ranges).toEqual([
      { value: "1Y", selected: false },
      { value: "3Y", selected: true },
      { value: "ALL", selected: false },
    ]);
    expect(returns.figures.map((f: Shown) => f.label)).toEqual([
      "Value change",
      "Market change",
      "Net contributions",
      "Return",
    ]);
    for (const f of returns.figures) expect(f.value).not.toBe("");
    expect(returns.figures[0].arrow).toBe("up");
  });

  it("has none on a hidden account or a cash account", () => {
    expect(page("brokerage", {}, withAccount("brokerage", { hidden: true })).returns).toBeNull();
    expect(page(demo.accounts[0]?.id ?? "").returns).toBeNull();
  });

  it("asks for the range it shows when not on demo data", () => {
    const found = views.account?.(
      { snapshot: demo, today: DEMO_TODAY },
      { id: "brokerage", returnsRange: "3Y" },
    ) as Shown;
    expect(found.reads.map((r: Shown) => r.file)).toContain("investments-3Y");
    expect(found.account.returns.figures[0].value).toBe("-");
  });
});

describe("by account", () => {
  it("shows the demo brokerage value and market change", () => {
    const rows = view("wealth", {}).investments.byAccount;
    expect(rows[0]).toMatchObject({ id: "brokerage", value: "$61,400", marketChange: "$7,404" });
  });

  it("names a short mask once", () => {
    const short = withAccount("brokerage", { mask: "12" });
    const rows = view("wealth", {}, short).investments.byAccount;
    const row = rows.find((r: Shown) => r.id === "brokerage");
    expect(row.name).toBe(page("brokerage", {}, short).name);
    expect(row.name).toBe("Brokerage 12");
  });
});

describe("answers read from the server", () => {
  const answer = JSON.stringify(demoInvestments("2025-12-10", DEMO_TODAY));
  const live = (name: string, params: Record<string, unknown>, snapshot: Snapshot = demo) =>
    views[name]?.({ snapshot, today: DEMO_TODAY }, params) as Shown;
  const returns = (returnsRange: string, data: object) =>
    live("account", { id: "brokerage", returnsRange, data }).account.returns;

  it("never shows one range's returns under another", () => {
    const data = { "returns-1Y": answer, investments: answer };
    expect(returns("1Y", data).figures[0].value).not.toBe("-");
    const unread = returns("3Y", data);
    expect(unread.ranges[1]).toEqual({ value: "3Y", selected: true });
    expect(unread.figures.map((f: Shown) => f.value)).toEqual(["-", "-", "-", "-"]);
  });

  it("starts ALL where web does, on the first day of net worth", () => {
    const ask = (data: object) =>
      live("account", { id: "brokerage", returnsRange: "ALL", data }).reads;
    const netWorth = live("wealth", {}).reads.find((r: Shown) => r.key === "netWorth");
    const before = ask({});
    expect(before).toContainEqual(netWorth);
    expect(before.map((r: Shown) => r.file)).not.toContain("investments-ALL");

    const [first] = demoNetWorthByAccount(true);
    const history = JSON.stringify([{ ...first, date: "2024-03-05" }]);
    const known = ask({ netWorth: history });
    const all = (reads: Shown) => reads.find((r: Shown) => r.file === "investments-ALL")?.path;
    expect(all(known)).toBe(`api/investments/performance?from=2024-03-05&to=${DEMO_TODAY}`);
    const shared = live("wealth", { investmentRange: "ALL", data: { netWorth: history } }).reads;
    expect(all(known)).toBe(all(shared));
  });

  it("names a row for an account hidden since the answer", () => {
    const hidden = withAccount("ira", { hidden: true });
    const { investments } = live("wealth", { data: { investments: answer } }, hidden);
    expect(investments.byAccount.map((r: Shown) => r.name)).not.toContain("ira");
  });

  it("dates no holdings when there are none to date", () => {
    const old = withAccount("brokerage", {
      holdingsMissed: "old" as const,
      holdingsReadOn: "2026-11-02",
    });
    expect(page("brokerage", {}, { ...old, holdings: [] }).holdingsNote).toBeNull();
  });

  it("says the date of the last read while an account without holdings loads, as web does", () => {
    const loading = withAccount("brokerage", {
      holdingsMissed: "loading",
      holdingsReadOn: "2001-11-02",
    });
    expect(page("brokerage", {}, { ...loading, holdings: [] }).holdingsNote).toBe("As of Nov 2");
  });
});

it("gives the market change tile an arrow and a bare amount", () => {
  const market = view("wealth", {}).investments.tiles.find(
    (t: Shown) => t.label === "Market change",
  );
  expect(market).toMatchObject({ arrow: "up", value: expect.stringMatching(/^\$[\d,]+$/) });
});
