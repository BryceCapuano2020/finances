import type {
  Account,
  BudgetLine,
  Category,
  Goal,
  Insight,
  NetWorthPoint,
  RecurringStream,
  SavedFilter,
  Snapshot,
  Transaction,
  TransferPair,
} from "@finances/core";
import { addDays, daysBetween, timeWeightedReturn } from "@finances/core";
import { HISTORY_DAYS } from "./lib/constants.ts";
import type { InvestmentPerformance, ValuePoint } from "./lib/investments.ts";
import type { PlaidItem } from "./lib/plaid.ts";
import type { SyncStatus } from "./lib/syncStatus.ts";

export const DEMO_TODAY = "2030-12-10";

const MASKS: Record<string, string> = {
  checking: "1001",
  savings: "1002",
  card1: "2001",
  card2: "2002",
  card3: "2003",
  brokerage: "3001",
  ira: "3002",
  auto: "4001",
};

const account = (id: string, name: string, type: Account["type"], balance: number): Account => ({
  id,
  source: id === "brokerage" ? "snaptrade" : id.startsWith("monarch:") ? "monarch" : "plaid",
  externalId: id,
  name,
  institution:
    type === "investment"
      ? "Example Brokerage"
      : type === "credit"
        ? "Example Card Co"
        : "Example Bank",
  ...(MASKS[id] ? { mask: MASKS[id] } : {}),
  type,
  subtype: "",
  balanceCents: balance * 100,
  updatedAt: `${DEMO_TODAY}T08:00:00Z`,
});

const accounts: Account[] = [
  account("checking", "Checking", "cash", 14_800),
  account("savings", "Savings", "cash", 42_000),
  account("card1", "Card 1", "credit", -1_840),
  account("card2", "Card 2", "credit", -620),
  account("card3", "Card 3", "credit", 45),
  account("brokerage", "Brokerage", "investment", 61_400),
  account("ira", "Roth IRA", "investment", 58_200),
  { ...account("auto", "Auto loan", "loan", -6_200), updatedAt: "2030-12-02T08:00:00Z" },
  { ...account("monarch:history-1", "Monarch history", "cash", 5_000), closedOn: "2030-01-01" },
];

const category = (
  id: string,
  name: string,
  group: string,
  kind: Category["kind"],
  variability: Category["variability"],
  rollover = false,
): Category => ({ id, name, group, kind, variability, rollover, emoji: "", disabled: false });

const categories: Category[] = [
  category("paycheck", "Paychecks", "Income", "income", null),
  category("rent", "Rent", "Housing", "expense", "fixed"),
  category("utilities", "Gas & electric", "Housing", "expense", "fixed"),
  category("internet", "Internet", "Housing", "expense", "fixed"),
  category("gym", "Gym", "Health", "expense", "fixed"),
  category("streaming", "Streaming", "Entertainment", "expense", "fixed"),
  category("groceries", "Groceries", "Food", "expense", "flexible", true),
  category("restaurants", "Restaurants", "Food", "expense", "flexible"),
  category("coffee", "Coffee shops", "Food", "expense", "flexible"),
  category("shopping", "Shopping", "Lifestyle", "expense", "flexible"),
  category("transit", "Public transit", "Transport", "expense", "flexible"),
  category("pets", "Pets", "Lifestyle", "expense", "flexible"),
  category("insurance", "Insurance", "Transport", "expense", "non_monthly"),
  category("travel", "Travel", "Lifestyle", "expense", "non_monthly"),
  category("transfer", "Transfer", "Transfers", "transfer", null),
  category("security-deposit", "Security deposit", "Transfers", "transfer", null),
];

const planned: Record<string, number> = {
  rent: 2000,
  utilities: 100,
  internet: 55,
  gym: 130,
  streaming: 16,
  groceries: 450,
  restaurants: 580,
  coffee: 15,
  shopping: 350,
  transit: 100,
  insurance: 150,
  travel: 200,
};

const budget: BudgetLine[] = Object.entries(planned).map(([categoryId, dollars]) => ({
  month: "2030-12",
  categoryId,
  plannedCents: dollars * 100,
  rolloverCents: categoryId === "groceries" ? 4_000 : 0,
}));

const buildTransactions = (): Transaction[] => {
  const list: Transaction[] = [];
  let seed = 7;
  const rand = (min: number, max: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return min + (seed % (max - min + 1));
  };
  const add = (
    date: string,
    accountId: string,
    merchant: string,
    categoryId: string | null,
    cents: number,
  ) => {
    const age = daysBetween(date, DEMO_TODAY);
    list.push({
      id: `t${list.length}`,
      accountId,
      date,
      amountCents: cents,
      merchant,
      rawDescription: merchant.toUpperCase(),
      categoryId,
      notes: "",
      pending: age === 0,
      reviewed: age > 6,
    });
  };
  for (let i = HISTORY_DAYS; i >= 0; i--) {
    const date = addDays(DEMO_TODAY, -i);
    const day = Number(date.slice(8));
    const month = date.slice(0, 7);
    if (day === 1) add(date, "checking", "Maple Property Mgmt", "rent", -200_000);
    if (day === 7) {
      add(date, "checking", "Transfer to Savings", "transfer", -100_000);
      add(date, "savings", "Transfer from Checking", "transfer", 100_000);
    }
    if (day === 9) add(date, "checking", "City Power & Gas", "utilities", -rand(7_000, 11_000));
    if (day === 14) add(date, "checking", "Fastlane Internet", "internet", -5_500);
    if (day === 15) add(date, "card1", "Ironworks Gym", "gym", -12_995);
    if (day === 22) add(date, "card1", "StreamBox", "streaming", -1_599);
    if (day === 20 && Number(month.slice(5)) % 3 === 0)
      add(date, "checking", "Shield Insurance", "insurance", -45_000);
    if (day === 12 && month.endsWith("-07")) add(date, "card2", "Skyway Air", "travel", -62_000);
    if (i >= 8 && (i - 8) % 14 === 0)
      add(date, "checking", "Northwind Payroll", "paycheck", 320_000);
    if (i % 4 === 0) add(date, "card1", "Corner Market", "groceries", -rand(3_500, 8_500));
    if (i % 6 === 2) add(date, "card1", "Harbor Ramen", "restaurants", -rand(2_800, 7_500));
    if (i % 3 === 1) add(date, "card1", "Bluebird Coffee", "coffee", -rand(450, 850));
    if (i % 11 === 5) add(date, "card2", "Trailhead Outfitters", "shopping", -rand(3_000, 14_000));
    if (i % 3 === 0) add(date, "card1", "Metro Transit", "transit", -250);
  }
  add("2030-12-08", "card2", "Pine Street Hardware", null, -14_800);
  const last = (id: string) => {
    const t = list.at(-1);
    if (t) t.id = id;
  };
  list.at(-1)!.categoryConfidence = "low";
  add("2030-12-09", "card1", "Harbor Ramen Group", "restaurants", -8_000);
  last("t-dinner");
  add("2030-11-12", "checking", "Maple Court Deposit Refund", "rent", 150_000);
  last("t-deposit");
  add("2030-12-10", "checking", "Sam Rivera", null, 3_000);
  last("t-sam");
  add("2030-12-05", "card2", "Gear Depot", "shopping", -12_000);
  last("t-gear");
  add("2030-12-06", "checking", "Lee Park", null, 4_500);
  last("t-lee");
  add("2030-12-04", "card1", "Group Gift", "shopping", -6_000);
  last("t-gift");
  add("2030-12-05", "checking", "Jo Alvarez", null, 2_000);
  last("t-jo");
  add("2030-10-20", "card1", "Lakeside Cabin", "travel", -20_000);
  add("2030-12-06", "checking", "Riley Chen", "travel", 5_000);
  add("2030-12-05", "checking", "Casey Lin", "travel", 2_000);
  add("2030-12-03", "checking", "Venmo", "restaurants", -1_800);
  list.at(-1)!.rawDescription = "VENMO PAYMENT RILEY CHEN";
  list.at(-1)!.reviewed = true;
  last("t-venmo");
  add("2030-12-07", "card2", "Trailhead Outfitters Return", "shopping", 90_000);
  last("t-return");
  add("2030-12-02", "card1", "Lantern Cafe", "coffee", -163);
  list.at(-1)!.reviewed = true;
  last("t-cafe-posted");
  add("2030-12-02", "card1", "Lantern Cafe", "coffee", -163);
  last("t-cafe-pending");
  list.at(-1)!.pending = true;
  list.at(-1)!.reviewed = true;
  add("2030-12-02", "card1", "Metro Transit Refund", "transit", 1_500);
  last("t-transit-refund");
  list.at(-1)!.pending = true;
  list.at(-1)!.reviewed = true;
  for (const t of list) {
    if (t.merchant === "Corner Market") t.logoUrl = LOGO;
    if (t.merchant === "Skyway Air") t.tagIds = ["trip"];
    if (t.merchant === "Ironworks Gym") t.tagIds = ["work"];
  }
  return list.reverse();
};

const LOGO =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Crect width='20' height='20' fill='%230f766e'/%3E%3Ctext x='10' y='14.5' font-size='12' font-family='sans-serif' font-weight='700' text-anchor='middle' fill='white'%3EC%3C/text%3E%3C/svg%3E";

const dayTransfers = (list: Transaction[]): TransferPair[] => {
  const out = list.find(
    (t) => t.date === "2030-12-07" && t.categoryId === "transfer" && t.amountCents < 0,
  );
  const into = list.find(
    (t) => t.date === "2030-12-07" && t.categoryId === "transfer" && t.amountCents > 0,
  );
  return out && into ? [{ id: "pair1", outId: out.id, inId: into.id, confirmed: true }] : [];
};

const recurring: RecurringStream[] = [
  ["rent", "Maple Property Mgmt", "monthly", 200_000, "2031-01-01"],
  ["gym", "Ironworks Gym", "monthly", 12_995, "2030-12-15"],
  ["internet", "Fastlane Internet", "monthly", 5_500, "2030-12-19"],
  ["streaming", "StreamBox", "monthly", 1_599, "2030-12-22"],
  ["insurance", "Shield Insurance", "quarterly", 45_000, "2030-12-20"],
].map(([categoryId, merchant, cadence, amountCents, nextDate]) => ({
  id: `r-${categoryId}`,
  merchant: String(merchant),
  cadence: cadence as RecurringStream["cadence"],
  amountCents: -Number(amountCents),
  accountId: null,
  categoryId: String(categoryId),
  lastDate: categoryId === "gym" ? "2030-12-03" : null,
  nextDate: categoryId === "gym" ? "2031-01-03" : String(nextDate),
}));

const goals: Goal[] = [
  {
    id: "g1",
    name: "Emergency fund",
    targetCents: 2_400_000,
    currentCents: 1_680_000,
    monthlyPlannedCents: 100_000,
  },
  {
    id: "g2",
    name: "Trip fund",
    targetCents: 400_000,
    currentCents: 110_000,
    monthlyPlannedCents: 30_000,
  },
  {
    id: "g3",
    name: "Down payment",
    targetCents: 6_000_000,
    currentCents: 1_950_000,
    monthlyPlannedCents: 150_000,
  },
  {
    id: "g4",
    name: "New laptop",
    targetCents: 300_000,
    currentCents: 0,
    monthlyPlannedCents: 0,
    accountIds: ["savings"],
  },
];

const insights: Insight[] = [
  {
    key: "budget_drift:fixed:rent:2030-12",
    kind: "budget_drift",
    severity: "act",
    title: "Rent budget is $500 below what you pay",
    detail: "The rent line has been $2,000 for three months. Raise the budget to match.",
    label: "Rent",
    link: "/plan",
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
  snaptrade: {
    source: "snaptrade",
    startedAt: `${DEMO_TODAY}T07:46:20Z`,
    finishedAt: `${DEMO_TODAY}T07:46:31Z`,
    ok: true,
    counts: { accounts: 1, holdings: 14 },
  },
};

export const demoSnapshot = (): Snapshot => {
  const transactions = buildTransactions();
  return {
    asOf: DEMO_TODAY,
    accounts,
    categories,
    transactions,
    transferPairs: dayTransfers(transactions),
    budgetSettings: {
      savingsTargetCents: 100_000,
      offCategoryIds: [],
      sinkingFunds: [{ categoryId: "insurance", targetCents: 90_000, dueDate: "2031-03-15" }],
    },
    paybackLinks: [{ id: "pl2", chargeId: "t-gear", paybackId: "t-lee", confirmed: true }],
    tags: [
      { id: "trip", name: "trip" },
      { id: "work", name: "work" },
    ],
    budget,
    recurring,
    goals,
    rules: [
      {
        id: "rule1",
        criteria: { merchant: { op: "eq", value: "Corner Market" } },
        actions: { setCategoryId: "groceries" },
      },
      {
        id: "rule1b",
        criteria: { merchant: { op: "eq", value: "Corner Market" } },
        actions: { setCategoryId: "groceries" },
      },
      {
        id: "rule2",
        criteria: { merchant: { op: "contains", value: "Coffee" } },
        actions: { setCategoryId: "coffee" },
      },
      {
        id: "rule3",
        criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
        actions: { setCategoryId: "gym" },
      },
      {
        id: "rule3b",
        criteria: { merchant: { op: "eq", value: "Ironworks Gym" } },
        actions: { setCategoryId: "shopping", addTags: ["work"] },
      },
      {
        id: "rule6",
        criteria: { merchant: { op: "eq", value: "Sam Rivera" }, accountIds: ["checking"] },
        actions: { paybackCategoryId: "restaurants" },
      },
      {
        id: "rule5",
        criteria: { merchant: { op: "eq", value: "Old Cafe" } },
        actions: { setCategoryId: "coffee" },
      },
      {
        id: "rule6b",
        criteria: { merchant: { op: "contains", value: "Bookshop" } },
        actions: { setCategoryId: "shopping", hide: true },
      },
    ],
    holdings: [],
  };
};

const LATE_ACCOUNT_CENTS = 4_000_000;
const CONNECTED_DAYS_AGO = 200;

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
export const demoPlaidItems = (): PlaidItem[] => [
  {
    itemId: "item1",
    institutionName: "Example Bank",
    error: null,
    createdAt: "2030-06-01T00:00:00Z",
  },
  {
    itemId: "item2",
    institutionName: "Example Card Co",
    error: "ITEM_LOGIN_REQUIRED",
    createdAt: "2030-07-01T00:00:00Z",
  },
  {
    itemId: "item3",
    institutionName: "Example Brokerage",
    error: null,
    createdAt: "2030-08-01T00:00:00Z",
  },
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
): InvestmentPerformance => {
  const total = accounts
    .filter((a) => a.type === "investment")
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
