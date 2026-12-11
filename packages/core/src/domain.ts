export type Cents = number;
export type IsoDate = string;
export type IsoMonth = string;
export type IsoTimestamp = string;

export type SourceName = "plaid" | "monarch" | "snaptrade" | "manual";

export type AccountType = "cash" | "credit" | "investment" | "loan" | "other";

export interface Account {
  id: string;
  source: SourceName;
  externalId: string;
  name: string;
  institution: string;
  type: AccountType;
  subtype: string;
  balanceCents: Cents;
  updatedAt: IsoTimestamp;
}

export type CategoryKind = "income" | "expense" | "transfer";
export type Variability = "fixed" | "flexible" | "non_monthly";

export interface Category {
  id: string;
  name: string;
  group: string;
  kind: CategoryKind;
  variability: Variability | null;
  rollover: boolean;
  emoji: string;
  disabled: boolean;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: IsoDate;
  amountCents: Cents;
  merchant: string;
  rawDescription: string;
  categoryId: string | null;
  providerCategory?: string;
  notes: string;
  pending: boolean;
  reviewed: boolean;
}

export interface BudgetLine {
  month: IsoMonth;
  categoryId: string;
  plannedCents: Cents;
  rolloverCents: Cents;
}

export type Cadence = "weekly" | "biweekly" | "semimonthly" | "monthly" | "quarterly" | "annual";

export interface RecurringStream {
  id: string;
  merchant: string;
  cadence: Cadence;
  amountCents: Cents;
  accountId: string | null;
  categoryId: string | null;
  lastDate: IsoDate | null;
  nextDate: IsoDate | null;
}

export interface Goal {
  id: string;
  name: string;
  targetCents: Cents;
  currentCents: Cents;
  monthlyPlannedCents: Cents;
}

export interface RuleCriteria {
  merchant?: { op: "eq" | "contains"; value: string };
  statementContains?: string;
  amount?: { op: "eq" | "gt" | "lt" | "between"; cents: Cents; toCents?: Cents };
  accountIds?: string[];
}

export interface RuleActions {
  setCategoryId?: string;
  setMerchant?: string;
  addTags?: string[];
  linkGoalId?: string;
}

export interface Rule {
  id: string;
  criteria: RuleCriteria;
  actions: RuleActions;
}

export interface Holding {
  accountId: string;
  symbol: string;
  quantity: number;
  valueCents: Cents;
  costBasisCents: Cents | null;
}

export interface NetWorthPoint {
  date: IsoDate;
  assetsCents: Cents;
  liabilitiesCents: Cents;
}

export interface Snapshot {
  asOf: IsoDate;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budget: BudgetLine[];
  recurring: RecurringStream[];
  goals: Goal[];
  rules: Rule[];
  holdings: Holding[];
}

export type InsightKind = "budget_drift" | "cash_savings" | "data_hygiene";
export type Severity = "info" | "warn" | "act";

export interface Figure {
  label: string;
  cents?: Cents;
  value?: string;
}

export interface Insight {
  key: string;
  kind: InsightKind;
  severity: Severity;
  title: string;
  detail: string;
  figures: Figure[];
  subjectIds: string[];
}

export type Detector = (snapshot: Snapshot) => Insight[];

export type Side = "buy" | "sell";

export interface Proposal {
  symbol: string;
  side: Side;
  notionalCents: Cents;
  thesis: string;
  exitCondition: string;
}

export interface PaperRun {
  id: string;
  runAt: IsoTimestamp;
  strategy: string;
  model: string;
  equityCents: Cents;
  benchmarkSymbol: string;
  benchmarkEquityCents: Cents;
  llmCostCents: Cents;
  proposals: Proposal[];
}

export interface SyncResult {
  source: SourceName;
  startedAt: IsoTimestamp;
  finishedAt: IsoTimestamp;
  ok: boolean;
  counts: Record<string, number>;
  error?: string;
}
