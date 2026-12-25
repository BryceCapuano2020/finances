import { addMonths, historyStart, monthOf, type Snapshot, windowed } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import type { FlowState } from "../../lib/cashflowState.ts";
import { type Household, households } from "./households.ts";
import { element, tokens } from "./html.ts";

let params = new Map<string, string>();
let state: FlowState;
let read: Snapshot | "failed" | undefined;
let CashFlowSection: typeof import("../../screens/CashFlowScreen.tsx").CashFlowSection;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

let loadedAsHistory: { from: string; snapshot: Household["snapshot"] };

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useParam: (key: string) => params.get(key) ?? null,
  }));
  vi.doMock("../../lib/cashflowState.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../lib/cashflowState.ts")>()),
    loadFlowState: () => state,
  }));
  vi.doMock("@finances/core", async (importOriginal) => {
    const core = await importOriginal<typeof import("@finances/core")>();
    return { ...core, historyLimits: core.periodLimits };
  });
  vi.doMock("../../hooks/useHistorySnapshot.ts", () => ({
    useHistorySnapshot: (wanted: boolean) => ({
      history: wanted ? loadedAsHistory : undefined,
      failed: false,
      retry: () => {},
    }),
  }));
  vi.doMock("../../hooks/useLongerSnapshot.ts", () => ({
    useLongerSnapshot: (wanted: boolean) => ({
      longer: wanted && typeof read === "object" ? presentAccounts(read) : undefined,
      loading: wanted && read === undefined,
      failed: wanted && read === "failed",
    }),
  }));
  ({ CashFlowSection } = await import("../../screens/CashFlowScreen.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

type Shared = Record<string, any>;

afterAll(() => setShowCents(false));

const web = (house: Household, p: string): string => {
  params = new Map([["p", p]]);
  loadedAsHistory = {
    from: historyStart(house.today),
    snapshot: presentAccounts(house.snapshot),
  };
  setShowCents(house.snapshot.preferences?.showCents === true);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    today: house.today,
    historyFrom: historyStart(house.today),
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <CashFlowSection />
    </DataContext.Provider>,
  );
};

const shared = (house: Household, p: string): Shared =>
  views.cashFlow?.(
    { snapshot: house.snapshot, today: house.today },
    { p, ...state, open: state.opened, longer: read },
  ) as Shared;

const dash = (value: string | null) => value ?? "-";

const check = (house: Household, p: string, chosen: Partial<FlowState>) => {
  state = {
    projected: false,
    opened: [],
    all: false,
    compare: false,
    table: true,
    selected: null,
    sort: "newest",
    ...chosen,
  };
  const html = web(house, p);
  const v = shared(house, p);

  expect(tokens(element(html, /<div class="hero-top/))).toEqual([
    v.lead.label,
    v.lead.value,
    ...v.figures.flatMap((f: Shared) => [f.label, f.value]),
  ]);
  const expected = tokens(element(html, /<span class="flow-legend"/));
  expect(expected).toEqual(v.expected ? [v.expected.label, v.expected.value] : []);
  const body = tokens(element(element(html, /<table class="flow-table"/), /<tbody/));
  expect(body.filter((t) => t !== "<i></i>")).toEqual(
    v.table.flatMap((r: Shared) => [
      r.name,
      r.value,
      dash(r.average),
      dash(r.usual),
      dash(r.change),
    ]),
  );
  const panel = element(html, /<aside[^>]*class="flow-panel"/);
  if (!v.panel) {
    expect(panel).toBe("");
    return;
  }
  expect(tokens(element(panel, /<div class="flow-trio"/))).toEqual(
    v.panel.figures.flatMap((f: Shared) => [f.label, f.value]),
  );
  expect(
    tokens(element(panel, /<div class="flow-panel-head"/)).filter((t) => t !== "<i></i>"),
  ).toEqual([v.panel.name, v.panel.period]);
  const lists = [...panel.matchAll(/<ul class="flow-tx"/g)].map((m) =>
    element(panel.slice(m.index), /<ul/),
  );
  const text = tokens(panel);
  if (v.panel.failed) expect(text).toContain(v.panel.failed);
  if (v.panel.loading) expect(panel).toContain("skeleton");
  const rows = tokens(v.panel.count > 0 ? (lists[0] ?? "") : "");
  for (const row of v.panel.rows) {
    expect(rows).toContain(row.title);
    expect(rows).toContain(row.amount.text);
    expect(rows).toContain(row.date);
  }
  expect(rows.filter((t) => v.panel.rows.some((r: Shared) => r.date === t))).toHaveLength(
    v.panel.rows.length,
  );
  const upcoming = tokens(v.panel.upcoming.length ? (lists.at(-1) ?? "") : "");
  expect(upcoming).toEqual(v.panel.upcoming.flatMap((u: Shared) => [u.name, u.date, u.amount]));
};

const run = (house: Household, index: number) => {
  const p = `month:${house.month}-01`;
  const kind = (["week", "day", "year"] as const)[index % 3] ?? "week";
  check(house, p, {});
  check(house, `year:${house.month}-01`, { all: true, sort: "biggest" });
  check(house, `${kind}:${house.month}-01`, { all: true });
  check(house, p, { all: true, projected: true });
  const all = shared(house, p).table.filter((r: Shared) => r.opens === "panel");
  for (const [i, node] of all.slice(0, 3).entries())
    check(house, p, { all: true, selected: node.id, projected: i === 1 });
};

afterAll(() => setShowCents(false));

describe("cash flow reads the same on web and in the shared view", () => {
  const all = households();

  it("matches for demo data", () => {
    const [demo] = all as [Household];
    for (let i = 0; i < 3; i += 1) run(demo, i);
  });

  it("matches while a panel that lacks rows loads, has loaded and has failed", () => {
    const [demo] = all as [Household];
    const month = monthOf(demo.today);
    const cut = {
      ...demo,
      snapshot: windowed(demo.snapshot, `${addMonths(month, -2)}-01`),
    };
    const p = `year:${month}-01`;
    const seen = [undefined, "failed" as const, demo.snapshot].map((longer) => {
      read = longer;
      check(cut, p, { all: true });
      const node = shared(cut, p)
        .table.filter((r: Shared) => r.opens === "panel")
        .find((r: Shared) => {
          check(cut, p, { all: true, selected: r.id });
          return shared(cut, p).panel.categoryId !== null;
        });
      expect(node).toBeDefined();
      check(cut, p, { all: true, selected: node.id });
      const { panel, longer: wanted } = shared(cut, p);
      read = undefined;
      expect(wanted).not.toBeNull();
      return [panel.loading, panel.failed !== null, panel.rows.length > 0];
    });
    expect(seen).toEqual([
      [true, false, false],
      [false, true, false],
      [false, false, true],
    ]);
  });

  it("matches for 200 generated households", () => {
    all.slice(1).forEach(run);
  }, 120_000);
});
