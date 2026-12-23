import type { Account, Category, Snapshot, Transaction } from "@finances/core";

export const account = (id: string, over: Partial<Account> = {}): Account => ({
  id,
  source: "manual",
  externalId: id,
  name: "Everyday Checking",
  institution: "Sample Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 250_000,
  updatedAt: "2030-01-15T00:00:00Z",
  ...over,
});

export const category = (id: string, over: Partial<Category> = {}): Category => ({
  id,
  name: "Groceries",
  group: "Food",
  kind: "expense",
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
  ...over,
});

export const row = (id: string, over: Partial<Transaction> = {}): Transaction => ({
  id,
  accountId: "a1",
  date: "2030-01-10",
  amountCents: -1234,
  merchant: "Market",
  rawDescription: "MARKET",
  categoryId: "c1",
  notes: "",
  pending: false,
  reviewed: false,
  ...over,
});

export const household = (over: Partial<Snapshot> = {}): Snapshot => ({
  asOf: "2030-01-15",
  accounts: [account("a1")],
  categories: [category("c1")],
  transactions: [row("t1"), row("t2", { date: "2030-01-11" })],
  budget: [{ month: "2030-01", categoryId: "c1", plannedCents: 30_000, rolloverCents: 0 }],
  recurring: [],
  rules: [],
  holdings: [],
  ...over,
});
