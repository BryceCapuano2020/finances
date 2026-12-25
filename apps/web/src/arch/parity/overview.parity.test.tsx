import { addMonths, historyStart, monthOf, type Snapshot, windowed } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type Household, households } from "./households.ts";
import { attributes, element, section, tokens } from "./html.ts";

let params = new Map<string, string>();
type Longer = Snapshot | "failed" | undefined;
let read: Longer;
let Dashboard: typeof import("../../screens/Dashboard.tsx").Dashboard;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

let loadedAsHistory: { from: string; snapshot: Household["snapshot"] };

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useParam: (key: string) => params.get(key) ?? null,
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
  vi.doMock("../../components/Reveal.tsx", () => ({
    Reveal: ({ children }: { children: unknown }) => children,
  }));
  ({ Dashboard } = await import("../../screens/Dashboard.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../router.ts");
  vi.doUnmock("../../hooks/useLongerSnapshot.ts");
  vi.doUnmock("../../hooks/useHistorySnapshot.ts");
  vi.doUnmock("@finances/core");
  vi.doUnmock("../../components/Reveal.tsx");
  vi.resetModules();
});

type Overview = Record<string, any>;

const web = (house: Household, chosen: Record<string, string>): string => {
  params = new Map(Object.entries(chosen));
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
    editSnapshot: async () => {},
  } as unknown as Data;
  return renderToString(
    <DataContext.Provider value={data}>
      <Dashboard />
    </DataContext.Provider>,
  );
};

const shared = (house: Household, chosen: Record<string, string>): Overview =>
  views.overview?.(
    { snapshot: house.snapshot, today: house.today },
    { ...chosen, longer: read },
  ) as Overview;

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && String(t).trim() !== "").map(String);

const row = (r: Overview) => present(r.title, r.memo, ...(r.tags ?? [r.tag]), r.amount.text);

const stripTokens = (v: Overview) =>
  present(
    v.headline.label,
    v.upcoming,
    v.headline.value,
    v.headline.of,
    v.headline.flexible?.leftLabel,
    v.headline.flexible?.daysLabel,
    v.bills?.label,
    v.bills?.value,
  );

const breakdownTokens = (v: Overview) =>
  v.breakdown
    ? [
        "Breakdown",
        "All categories",
        v.breakdown.total,
        ...v.breakdown.rows.flatMap((s: Overview) => [
          s.name,
          s.amount.text,
          ...s.rows.flatMap(row),
          ...s.inside.flatMap((c: Overview) => [c.name, c.amount.text, ...c.rows.flatMap(row)]),
        ]),
      ]
    : [];

const dayTokens = (d: Overview, selected: boolean) =>
  present(
    d.title,
    selected ? "Recent" : null,
    d.total,
    d.empty,
    ...d.rows.flatMap(row),
    d.notSpending?.label,
    ...(d.notSpending?.rows.flatMap(row) ?? []),
    ...(d.notSpending?.bills.flatMap((b: Overview) => [b.name, b.tag, b.amount]) ?? []),
    d.notSpending?.transfers?.label,
    d.notSpending?.transfers?.count,
    d.notSpending?.transfers?.total,
  );

const yearTokens = (v: Overview) => [
  v.year.title,
  ...v.year.figures.flatMap((f: Overview) => [f.label, f.value]),
];

const changeTokens = (v: Overview) =>
  v.year.changes.length === 0
    ? []
    : [
        "Biggest changes against last year",
        "Category",
        v.year.title,
        v.year.changesAgainst,
        ...v.year.changes.flatMap((c: Overview) => [
          c.name,
          c.value,
          c.arrow === "down" ? "Down" : "Up",
          c.chip,
        ]),
      ];

const check = (house: Household, chosen: Record<string, string>) => {
  const html = web(house, chosen);
  const v = shared(house, chosen);
  const pace = section(html, "Spending pace");

  expect(tokens(element(html, /<h1/))).toEqual([v.period.label]);
  expect(tokens(element(pace, /<div class="hero-top/))).toEqual(stripTokens(v));
  expect(tokens(section(html, "Breakdown"))).toEqual(breakdownTokens(v));

  if (v.chart.waiting) expect(pace).not.toContain('class="spend-chart"');
  else {
    const chart = tokens(element(pace, /<div class="spend-chart"/));
    for (const end of v.chart.ends)
      expect(chart).toContain(end.name === "Plan" ? `Plan ${end.value}` : end.value);
    for (const tick of v.chart.yTicks) expect(chart).toContain(tick.label);
    expect(chart.includes("Could not load the average")).toBe(v.chart.note !== null);
    expect(chart.includes(v.chart.referenceName)).toBe(
      v.chart.ends.some((end: Overview) => end.on === "reference"),
    );
  }

  const calendar = section(html, "Calendar");
  expect(attributes(calendar, "aria-label").slice(1)).toEqual(
    v.calendar?.grid.days.map((d: Overview) => d.label) ?? [],
  );
  if (v.calendar)
    expect(tokens(calendar).slice(v.calendar.grid.weekdays.length)).toEqual(
      v.calendar.grid.days.flatMap((d: Overview) => present(d.number, d.amount?.text, d.due)),
    );

  expect(tokens(section(html, "Recent"))).toEqual(
    v.calendar?.recent.length
      ? [
          "Recent",
          "All transactions",
          ...v.calendar.recent.flatMap((g: Overview) => [g.title, ...g.rows.flatMap(row)]),
        ]
      : v.calendar && v.calendar.days.length === 0 && v.period.kind === "month"
        ? ["Recent", "All transactions"]
        : [],
  );
  const lists = [...html.matchAll(/<section class="day-list" aria-label="Selected day"/g)];
  expect(lists).toHaveLength(v.calendar?.days.length ?? 0);
  lists.forEach((found, i) => {
    expect(tokens(element(html.slice(found.index), /<section/))).toEqual(
      dayTokens(v.calendar.days[i], v.period.kind === "month"),
    );
  });

  const year = section(html, "Year");
  expect(tokens(element(year, /<section/)).slice(0, yearTokens(v).length)).toEqual(yearTokens(v));
  expect(tokens(element(year, /<table/))).toEqual(changeTokens(v));
  const labels = attributes(year, "aria-label");
  for (const bar of v.year.bars)
    expect(labels.some((label) => label.startsWith(bar.label))).toBe(true);
};

const choices = (house: Household, index: number): Record<string, string>[] => {
  const dated = house.snapshot.transactions.find((t) => t.date.startsWith(house.month));
  const date = dated?.date ?? `${house.month}-01`;
  const kind = (["week", "day", "year"] as const)[index % 3] ?? "week";
  return [
    { p: `month:${house.month}-01` },
    { p: `month:${house.month}-01`, day: date },
    { p: `${kind}:${date}` },
    { cmp: "previous" },
  ];
};

const difference = (house: Household): Household => ({
  ...house,
  snapshot: {
    ...house.snapshot,
    preferences: { ...house.snapshot.preferences, spendingChart: "difference" } as never,
  },
});

describe("overview reads the same on web and in the shared view", { timeout: 120_000 }, () => {
  const all = households();

  it("matches for demo data", () => {
    const [demo] = all as [Household];
    for (let i = 0; i < 3; i += 1) for (const chosen of choices(demo, i)) check(demo, chosen);
    check(difference(demo), {});
  });

  it("matches while a period that lacks rows loads, has loaded and has failed", () => {
    const [demo] = all as [Household];
    const month = monthOf(demo.today);
    const cut = {
      ...demo,
      snapshot: windowed(demo.snapshot, `${addMonths(month, -3)}-01`),
    };
    const chosen = { p: `month:${addMonths(month, -2)}-01` };
    const seen = [undefined, "failed" as const, demo.snapshot].map((state) => {
      read = state;
      check(cut, chosen);
      check(difference(cut), chosen);
      const flexible = shared(cut, chosen);
      const gap = shared(difference(cut), chosen);
      read = undefined;
      expect(flexible.longer).not.toBeNull();
      return [flexible.chart.reference.length > 0, flexible.chart.note !== null, gap.chart.waiting];
    });
    expect(seen).toEqual([
      [false, false, true],
      [false, true, false],
      [true, false, false],
    ]);
  });

  it("matches for 200 generated households", () => {
    all.slice(1).forEach((house, i) => {
      for (const chosen of choices(house, i)) check(house, chosen);
      check(difference(house), {});
    });
  }, 120_000);
});
