import { DEMO_TODAY, demoInvestments, demoSnapshot, type Snapshot } from "@finances/core";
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

  it("says a dash for a cost and gain that are not known", () => {
    expect(holding("VXUS").chip).toEqual({ label: "Gain", value: "-", arrow: null });
    expect(labelled(holding("VXUS"))).toMatchObject({ Cost: "-", Shares: "260" });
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
});

it("gives the market change tile an arrow and a bare amount", () => {
  const market = view("wealth", {}).investments.tiles.find(
    (t: Shown) => t.label === "Market change",
  );
  expect(market).toMatchObject({ arrow: "up", value: expect.stringMatching(/^\$[\d,]+$/) });
});
