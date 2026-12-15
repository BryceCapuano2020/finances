import type {
  Account,
  BudgetLine,
  Category,
  Goal,
  Holding,
  NetWorthPoint,
  RecurringStream,
  Rule,
  Transaction,
} from "@finances/core";
import { runDetectors } from "@finances/core";
import { d1Ledger } from "../../src/db/ledger.ts";

export const SEED_FIRST_DAY = "2029-01-01";
export const SEED_LAST_DAY = "2030-12-10";
export const SEED_TRANSACTIONS = 3_000;

const DAY_MS = 86_400_000;
const DAYS = 710;
const GROUPS = ["Food", "Home", "Transport", "Health", "Leisure", "Shopping", "Bills", "Giving"];

const lcg = (seed: number) => () => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};

const isoDay = (offset: number) =>
  new Date(Date.parse(SEED_FIRST_DAY) + offset * DAY_MS).toISOString().slice(0, 10);

const accounts = (): Account[] =>
  Array.from({ length: 12 }, (_, i) => {
    const type: Account["type"] =
      i < 3 ? "cash" : i < 7 ? "credit" : i < 9 ? "investment" : i === 9 ? "loan" : "other";
    return {
      id: `acct-${i}`,
      source: "plaid",
      externalId: `ext-acct-${i}`,
      name: `Sample Account ${i}`,
      institution: `Sample Institution ${i % 4}`,
      type,
      subtype: "",
      balanceCents: (type === "credit" || type === "loan" ? -1 : 1) * (50_000 + i * 90_000),
      updatedAt: `${SEED_LAST_DAY}T08:00:00Z`,
    };
  });

const categories = (): Category[] => [
  ...["Paycheck", "Interest", "Refunds"].map((name, i) => ({
    id: `cat-income-${i}`,
    name,
    group: "Income",
    kind: "income" as const,
    variability: null,
    rollover: false,
    emoji: "",
    disabled: false,
  })),
  {
    id: "cat-transfer",
    name: "Transfer",
    group: "Transfers",
    kind: "transfer",
    variability: null,
    rollover: false,
    emoji: "",
    disabled: false,
  },
  ...Array.from({ length: 35 }, (_, i) => ({
    id: `cat-${i}`,
    name: `Sample Category ${i}`,
    group: GROUPS[i % GROUPS.length] ?? "Food",
    kind: "expense" as const,
    variability: (["fixed", "flexible", "non_monthly"] as const)[i % 3] ?? null,
    rollover: i % 5 === 0,
    emoji: "",
    disabled: false,
  })),
];

const merchantName = (i: number) => `Sample Merchant ${i}`;
const MERCHANTS = 60;

const transactions = (): Transaction[] => {
  const next = lcg(7);
  const paychecks = Math.floor(DAYS / 14);
  const spending = Array.from({ length: SEED_TRANSACTIONS - paychecks }, (_, i): Transaction => {
    const merchant = Math.floor(next() * MERCHANTS);
    const day = Math.floor(next() * DAYS);
    return {
      id: `txn-${i}`,
      accountId: `acct-${Math.floor(next() * 7)}`,
      date: isoDay(day),
      amountCents: -(300 + Math.floor(next() * 25_000)),
      merchant: merchantName(merchant),
      rawDescription: `SAMPLE MERCHANT ${merchant} #${i}`,
      categoryId: merchant % 12 === 0 ? null : `cat-${merchant % 35}`,
      notes: "",
      pending: day > DAYS - 3,
      reviewed: next() < 0.7,
    };
  });
  const pay = Array.from(
    { length: paychecks },
    (_, i): Transaction => ({
      id: `txn-pay-${i}`,
      accountId: "acct-0",
      date: isoDay(i * 14),
      amountCents: 250_000,
      merchant: "Sample Employer",
      rawDescription: "SAMPLE EMPLOYER PAYROLL",
      categoryId: "cat-income-0",
      notes: "",
      pending: false,
      reviewed: true,
    }),
  );
  return [...spending, ...pay];
};

const rules = (): Rule[] =>
  Array.from({ length: 30 }, (_, i) => ({
    id: `rule-${i}`,
    criteria: { merchant: { op: "eq", value: merchantName(i) } },
    actions: { setCategoryId: `cat-${i % 35}` },
  }));

const recurring = (): RecurringStream[] =>
  Array.from({ length: 8 }, (_, i) => ({
    id: `stream-${i}`,
    merchant: merchantName(i),
    cadence: i % 3 === 0 ? "quarterly" : "monthly",
    amountCents: -(1_500 + i * 4_000),
    accountId: `acct-${i % 3}`,
    categoryId: `cat-${i}`,
    lastDate: "2030-11-15",
    nextDate: "2030-12-15",
  }));

const goals = (): Goal[] =>
  Array.from({ length: 5 }, (_, i) => ({
    id: `goal-${i}`,
    name: `Sample Goal ${i}`,
    targetCents: 500_000 * (i + 1),
    currentCents: 120_000 * (i + 1),
    monthlyPlannedCents: 25_000,
    accountIds: [`acct-${i % 3}`],
  }));

const months = () => Array.from({ length: 24 }, (_, i) => isoDay(i * 30).slice(0, 7));

const budgetLines = (month: string): BudgetLine[] =>
  Array.from({ length: 35 }, (_, i) => ({
    month,
    categoryId: `cat-${i}`,
    plannedCents: 20_000 + i * 1_000,
    rolloverCents: 0,
  }));

const holdings = (accountId: string): Holding[] =>
  Array.from({ length: 10 }, (_, i) => ({
    accountId,
    symbol: `SMP${i}`,
    quantity: 10 + i,
    valueCents: 100_000 + i * 5_000,
    costBasisCents: 90_000 + i * 5_000,
  }));

const netWorth = (): NetWorthPoint[] =>
  Array.from({ length: DAYS }, (_, i) => ({
    date: isoDay(i),
    assetsCents: 40_000_000 + i * 10_000,
    liabilitiesCents: 9_000_000 - i * 1_000,
  }));

const weeklyBalances = (all: Account[]) =>
  Array.from({ length: Math.floor(DAYS / 7) }, (_, w) =>
    all.map((a) => ({
      accountId: a.id,
      balanceCents: a.balanceCents + w * 500,
      date: isoDay(w * 7),
    })),
  ).flat();

export const seedLedger = async (db: D1Database) => {
  const ledger = d1Ledger(db);
  const all = accounts();
  await ledger.upsertAccounts(all);
  await ledger.upsertCategories(categories());
  await ledger.upsertTransactions(transactions());
  for (const month of months()) await ledger.replaceBudget(month, budgetLines(month));
  await ledger.replaceRecurring("plaid", recurring());
  await ledger.replaceGoals("plaid", goals());
  await ledger.replaceRules("plaid", rules());
  for (const a of all.filter((x) => x.type === "investment"))
    await ledger.replaceHoldings(a.id, holdings(a.id));
  await ledger.replaceNetWorth("plaid", netWorth());
  await ledger.recordBalances(weeklyBalances(all));
  await ledger.saveInsights(runDetectors(await ledger.snapshot(SEED_FIRST_DAY, SEED_LAST_DAY)));
  return ledger;
};
