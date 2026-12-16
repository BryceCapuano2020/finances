import type {
  Account,
  Category,
  Insight,
  NetWorthBandPoint,
  NetWorthPoint,
  RecurringStream,
  Rule,
  Transaction,
} from "@finances/core";

export const makeAccount = (over: Partial<Account> = {}): Account => ({
  id: "a1",
  source: "monarch",
  externalId: "ext-a1",
  name: "Everyday Checking",
  institution: "Sample Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 100_000,
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

export const makeCategory = (over: Partial<Category> = {}): Category => ({
  id: "c1",
  name: "Groceries",
  group: "Food",
  kind: "expense",
  variability: "flexible",
  rollover: true,
  emoji: "x",
  disabled: false,
  ...over,
});

export const makeTransaction = (over: Partial<Transaction> = {}): Transaction => ({
  id: "t1",
  accountId: "a1",
  date: "2026-01-10",
  amountCents: -5_000,
  merchant: "Corner Market",
  rawDescription: "CORNER MARKET 01",
  categoryId: "c1",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

export const makeInsight = (over: Partial<Insight> = {}): Insight => ({
  key: "k1",
  kind: "budget_drift",
  severity: "warn",
  title: "Title",
  detail: "Detail",
  figures: [{ label: "Over", cents: 1_000 }],
  subjectIds: ["c1"],
  ...over,
});

export const makeStream = (over: Partial<RecurringStream> = {}): RecurringStream => ({
  id: "r1",
  merchant: "Gym",
  cadence: "monthly",
  amountCents: -3_000,
  accountId: "a1",
  categoryId: null,
  lastDate: "2026-01-01",
  nextDate: null,
  ...over,
});

export const makeRule = (over: Partial<Rule> = {}): Rule => ({
  id: "u1",
  criteria: { merchant: { op: "contains", value: "Market" } },
  actions: { setCategoryId: "c1", addTags: ["x"] },
  ...over,
});

export const makeNetWorthPoint = (
  date: string,
  assetsCents: number,
  liabilitiesCents = 0,
): NetWorthPoint => ({ date, assetsCents, liabilitiesCents });

export const makeBandPoint = (
  date: string,
  assetsCents: number,
  liabilitiesCents = 0,
): NetWorthBandPoint => ({
  date,
  cashCents: assetsCents,
  investmentsCents: 0,
  otherCents: 0,
  assetsCents,
  liabilitiesCents,
});
