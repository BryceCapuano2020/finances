import type { DatedBalance, Insight, IsoDate, NetWorthPoint, SavedFilter } from "@finances/core";
import {
  addDays,
  DEMO_TODAY,
  daysBetween,
  demoAccounts,
  demoSnapshot,
  timeWeightedReturn,
} from "@finances/core";
import { HISTORY_DAYS } from "./lib/constants.ts";
import type { InvestmentPerformance, ValuePoint } from "./lib/investments.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";

export { DEMO_TODAY, demoSnapshot };

export const netInDemoSnapshot = () => {
  const snapshot = demoSnapshot();
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) =>
      t.id === "t-return" ? { ...t, amountCents: 90_000 } : t,
    ),
  };
};

const accounts = demoAccounts();

const insights: Insight[] = [
  {
    key: "budget_drift:fixed:rent:2030-12",
    kind: "budget_drift",
    severity: "act",
    title: "Rent budget is $500 below what you pay",
    detail: "The rent line has been $2,000 for three months. Raise the budget to match.",
    label: "Rent",
    link: "/budget",
    figures: [
      { label: "Budget", cents: 150_000 },
      { label: "Avg month", cents: 200_000 },
    ],
    subjectIds: ["rent"],
  },
  {
    key: "cash_savings:idle_cash:2030-12",
    kind: "cash_savings",
    severity: "warn",
    title: "Checking holds $9,800 above the buffer",
    detail: "A one month buffer is $5,000. Move the rest to savings.",
    label: "Idle cash",
    link: "/wealth",
    figures: [
      { label: "Idle", cents: 980_000 },
      { label: "Missed per month", cents: 3_300 },
    ],
    subjectIds: ["checking"],
  },
];

const syncs: SyncStatus = {
  plaid: {
    source: "plaid",
    startedAt: `${DEMO_TODAY}T07:46:00Z`,
    finishedAt: `${DEMO_TODAY}T07:46:20Z`,
    ok: true,
    counts: { accounts: 6, transactions: 412 },
  },
  monarch: {
    source: "monarch",
    startedAt: `${DEMO_TODAY}T06:00:00Z`,
    finishedAt: `${DEMO_TODAY}T06:00:10Z`,
    ok: true,
    counts: { accounts: 0 },
  },
};

const LATE_ACCOUNT_CENTS = 4_000_000;
const CONNECTED_DAYS_AGO = 200;

const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
};

const stepFor = (type: string, balanceCents: number, i: number, next: () => number): number => {
  const scale = Math.abs(balanceCents);
  if (type === "investment") return Math.round(scale * (0.0006 + (next() - 0.45) * 0.01));
  if (type === "credit")
    return i % 30 === 0 ? Math.round(scale * 0.8) : -Math.round(scale * next() * 0.03);
  return i % 14 === 0 ? Math.round(scale * 0.12) : -Math.round(scale * next() * 0.012);
};

const pathFor = (a: (typeof accounts)[number], days: number, seed: number): number[] => {
  const next = seeded(seed);
  const path = [0];
  for (let i = 1; i < days; i++)
    path.push((path[i - 1] ?? 0) + stepFor(a.type, a.balanceCents, i, next));
  const shift = a.balanceCents - (path.at(-1) ?? 0);
  return path.map((v) => v + shift);
};

export const demoAccountHistory = (from: IsoDate, to: IsoDate): DatedBalance[] => {
  const days = daysBetween(from, to);
  return accounts
    .filter((a) => !a.closedOn)
    .flatMap((a, n) =>
      pathFor(a, days, 7_919 * (n + 1)).map((balanceCents, i) => ({
        accountId: a.id,
        date: addDays(from, i),
        balanceCents,
      })),
    );
};

export const demoNetWorth = (backfill = true): NetWorthPoint[] => {
  const assets = accounts.filter((a) => a.balanceCents > 0).reduce((s, a) => s + a.balanceCents, 0);
  const liabilities = accounts
    .filter((a) => a.balanceCents < 0)
    .reduce((s, a) => s + a.balanceCents, 0);
  return Array.from({ length: HISTORY_DAYS * 3 + 1 }, (_, i) => {
    const back = HISTORY_DAYS * 3 - i;
    const wiggle = Math.round(Math.sin(i / 9) * 150_000);
    return {
      date: addDays(DEMO_TODAY, -back),
      assetsCents:
        assets -
        back * 9_000 +
        (back === 0 ? 0 : wiggle) -
        (!backfill && back > CONNECTED_DAYS_AGO ? LATE_ACCOUNT_CENTS : 0),
      liabilitiesCents: liabilities - back * 1_000,
    };
  });
};
export const demoSavedFilters = (): SavedFilter[] => [
  {
    id: "sf1",
    name: "Big charges",
    query: { minCents: 10_000, direction: "out", reviewed: false },
  },
];
export const demoInsights = (): Insight[] => insights;
export const demoSyncs = (): SyncStatus => syncs;
const plaidItem = (
  over: Partial<PlaidItem> & Pick<PlaidItem, "itemId" | "institutionName">,
): PlaidItem => ({
  error: null,
  createdAt: "2030-06-01T00:00:00Z",
  status: "live",
  consentExpiresAt: null,
  lastSyncedAt: null,
  syncRequested: false,
  historyReady: true,
  newAccounts: false,
  ...over,
});

export const demoPlaidItems = (): PlaidItem[] => [
  plaidItem({
    itemId: "item1",
    institutionName: "Example Bank",
    lastSyncedAt: "2030-12-10T07:48:00Z",
  }),
  plaidItem({
    itemId: "item2",
    institutionName: "Example Card Co",
    createdAt: "2030-07-01T00:00:00Z",
    error: "ITEM_LOGIN_REQUIRED",
    lastSyncedAt: "2030-12-07T08:00:00Z",
  }),
  plaidItem({
    itemId: "item3",
    institutionName: "Example Brokerage",
    createdAt: "2030-08-01T00:00:00Z",
    newAccounts: true,
    lastSyncedAt: "2030-12-10T05:00:00Z",
  }),
  plaidItem({
    itemId: "item4",
    institutionName: "Cedar Credit Union",
    createdAt: "2030-12-09T00:00:00Z",
    status: "preview",
    historyReady: false,
    historyPercent: 42,
  }),
  plaidItem({
    itemId: "item5",
    institutionName: "Harbor Card",
    createdAt: "2030-12-09T01:00:00Z",
    status: "preview",
  }),
  plaidItem({
    itemId: "item11",
    institutionName: "Summit Credit Union",
    createdAt: "2030-12-09T02:00:00Z",
    status: "linking",
  }),
  plaidItem({
    itemId: "item6",
    institutionName: "Lakeview Bank",
    createdAt: "2030-09-01T00:00:00Z",
    consentExpiresAt: "2030-12-21T00:00:00Z",
    lastSyncedAt: "2030-12-10T06:00:00Z",
  }),
  plaidItem({
    itemId: "item7",
    institutionName: "Maple Savings",
    createdAt: "2030-09-02T00:00:00Z",
    error: "INSTITUTION_DOWN",
    lastSyncedAt: "2030-12-09T06:02:00Z",
  }),
  plaidItem({
    itemId: "item8",
    institutionName: "Orchard IRA",
    createdAt: "2030-09-03T00:00:00Z",
    status: "paused",
    lastSyncedAt: "2030-12-08T06:00:00Z",
  }),
  plaidItem({
    itemId: "item9",
    institutionName: "Pinecrest Mortgage",
    createdAt: "2030-09-04T00:00:00Z",
    error: "USER_PERMISSION_REVOKED",
    lastSyncedAt: "2030-12-01T06:00:00Z",
  }),
  plaidItem({
    itemId: "item10",
    institutionName: "Quarry Savings",
    createdAt: "2030-09-05T00:00:00Z",
    error: "USER_ACCOUNT_REVOKED",
    lastSyncedAt: "2030-12-02T06:00:00Z",
  }),
];

const INVESTMENT_START_CENTS = 9_000_000;
const BENCHMARK_GAIN_RATIO = 1.05;
const MONTHLY_DEPOSIT_CENTS = 100_000;

const seriesReturn = (points: ValuePoint[], from: string, to: string) => {
  const balances = points.map((p) => ({
    accountId: "demo",
    date: p.date,
    balanceCents: p.valueCents,
  }));
  const flows = points
    .filter((_, i) => i > 0 && i % 30 === 0)
    .map((p) => ({ accountId: "demo", date: p.date, amountCents: MONTHLY_DEPOSIT_CENTS }));
  return timeWeightedReturn(balances, flows, from, to);
};

export const demoInvestments = (
  from: string,
  to: string,
  scenario: string | null = null,
  hiddenIds: readonly string[] = [],
): InvestmentPerformance => {
  const total = accounts
    .filter((a) => a.type === "investment" && !hiddenIds.includes(a.id))
    .reduce((sum, a) => sum + a.balanceCents, 0);
  if (scenario === "single-point") {
    const only = { date: to, valueCents: total };
    return {
      from,
      to,
      series: [only],
      portfolioValueCents: total,
      twr: { total: 0, annualized: null },
      benchmark: { symbol: "SPY", series: [only], twr: { total: 0, annualized: null } },
      contributions: { inCents: 0, outCents: 0, netCents: 0 },
      availability: { balances: true, flows: false, prices: true },
    };
  }
  const days = daysBetween(from, to);
  const dayPoint = (i: number, growth: number, bias: number): ValuePoint => {
    const deposits = Math.floor(i / 30) * MONTHLY_DEPOSIT_CENTS;
    const wiggle = Math.sin(i / 11 + bias) * 80_000;
    return {
      date: addDays(from, i),
      valueCents: Math.round(
        INVESTMENT_START_CENTS * (1 + growth * (i / Math.max(days, 1))) + deposits + wiggle,
      ),
    };
  };
  const indices = Array.from({ length: days + 1 }, (_, i) => i);
  const endOn = (points: ValuePoint[], end = total): ValuePoint[] => {
    const last = points.at(-1)?.valueCents || 1;
    return points.map((p) => ({ ...p, valueCents: Math.round((p.valueCents * end) / last) }));
  };
  const deposited = Math.floor(days / 30) * MONTHLY_DEPOSIT_CENTS;
  const series = endOn(indices.map((i) => dayPoint(i, 0.09, 0)));
  const raw = indices.map((i) => dayPoint(i, 0.11, 2));
  const rawFirst = raw[0]?.valueCents ?? 0;
  const startCents = series[0]?.valueCents ?? 0;
  const rawGain = (raw.at(-1)?.valueCents ?? 0) - rawFirst || 1;
  const gainScale = ((total - startCents) * BENCHMARK_GAIN_RATIO) / rawGain;
  const benchmarkSeries = raw.map((p) => ({
    ...p,
    valueCents: Math.round(startCents + (p.valueCents - rawFirst) * gainScale),
  }));
  return {
    from,
    to,
    series,
    portfolioValueCents: total,
    twr: seriesReturn(series, from, to),
    benchmark:
      scenario === "no-prices"
        ? null
        : {
            symbol: "SPY",
            series: benchmarkSeries,
            twr: seriesReturn(benchmarkSeries, from, to),
          },
    contributions: { inCents: deposited, outCents: 0, netCents: deposited },
    availability: { balances: true, flows: true, prices: scenario !== "no-prices" },
  };
};
