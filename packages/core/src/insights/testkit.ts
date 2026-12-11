import type {
  Account,
  BudgetLine,
  Category,
  Goal,
  RecurringStream,
  Rule,
  Snapshot,
  Transaction,
} from "../domain.ts";

export const emptySnapshot = (asOf = "2026-12-15"): Snapshot => ({
  asOf,
  accounts: [],
  categories: [],
  transactions: [],
  budget: [],
  recurring: [],
  goals: [],
  rules: [],
  holdings: [],
});

export const account = (over: Partial<Account> & { id: string }): Account => ({
  source: "manual",
  externalId: over.id,
  name: over.id,
  institution: "Test Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 0,
  updatedAt: "2026-12-15T00:00:00Z",
  ...over,
});

export const category = (over: Partial<Category> & { id: string }): Category => ({
  name: over.id,
  group: "Group",
  kind: "expense",
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
  ...over,
});

export const tx = (over: Partial<Transaction> & { id: string }): Transaction => ({
  accountId: "a1",
  date: "2026-12-01",
  amountCents: -1000,
  merchant: "Shop",
  rawDescription: "",
  categoryId: null,
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

export const line = (over: Partial<BudgetLine> & { categoryId: string }): BudgetLine => ({
  month: "2026-12",
  plannedCents: 0,
  rolloverCents: 0,
  ...over,
});

export const stream = (over: Partial<RecurringStream> & { id: string }): RecurringStream => ({
  merchant: "Stream",
  cadence: "monthly",
  amountCents: -1000,
  accountId: null,
  categoryId: null,
  lastDate: null,
  nextDate: null,
  ...over,
});

export const goal = (over: Partial<Goal> & { id: string }): Goal => ({
  name: over.id,
  targetCents: 0,
  currentCents: 0,
  monthlyPlannedCents: 0,
  ...over,
});

export const rule = (over: Partial<Rule> & { id: string }): Rule => ({
  criteria: {},
  actions: {},
  ...over,
});

export const withSnapshot = (over: Partial<Snapshot>): Snapshot => ({
  ...emptySnapshot(),
  ...over,
});
