import type { Preferences } from "./preferences/registry.ts";
import type { ScheduleEntry } from "./schedule/index.ts";

export type Cents = number;
export type IsoDate = string;
export type IsoMonth = string;
export type IsoTimestamp = string;

export type SourceName = "plaid" | "monarch" | "detected" | "manual";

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
  /** The bank gave no balance: the one here is the last it gave, or there never was one. */
  balanceMissing?: "stale" | "never";
  updatedAt: IsoTimestamp;
  closedOn?: IsoDate;
  openedOn?: IsoDate;
  replacedById?: string;
  /** The imported account this bank account is a part of, with what it took from it and when. */
  partOf?: string;
  partCents?: Cents;
  partOn?: IsoDate;
  rest?: { ofCents: Cents; since: IsoDate };
  disconnected?: boolean;
  /** Set while the bank's answers leave this account out: the last day it was in one. */
  bankLastReportedOn?: IsoDate;
  /** Investment deposits and withdrawals are complete from this day on. Unset means unknown. */
  depositsKnownSince?: IsoDate;
  /** The last day the bank answered with them. */
  depositsCheckedOn?: IsoDate;
  /** The last day the bank answered with its holdings. */
  holdingsReadOn?: IsoDate;
  /** Set while the holdings are older than the balance, or not ready at all. */
  holdingsMissed?: "loading" | "failed";
  mask?: string;
  officialName?: string;
  userName?: string;
  /** The stored name, kept when a view swaps `name` for a display name. */
  sourceName?: string;
  hidden?: boolean;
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
  defaultName?: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: IsoDate;
  amountCents: Cents;
  merchant: string;
  rawDescription: string;
  categoryId: string | null;
  categoryFromUser?: boolean;
  providerCategory?: string;
  categoryConfidence?: CategoryConfidence;
  logoUrl?: string;
  counterparty?: string;
  tagIds?: string[];
  notes: string;
  pending: boolean;
  countAsSpending?: boolean;
  sourceMerchant?: string;
  /** The bank's own name, where a rule wrote another over it. Pairing reads this one. */
  bankMerchant?: string;
  splits?: SplitLine[];
  splitOf?: string;
  reviewed: boolean;
}

export interface SplitLine {
  categoryId: string | null;
  amountCents: Cents;
}

export type CategoryConfidence = "very_high" | "high" | "medium" | "low" | "unknown";

export interface TransferPair {
  id: string;
  outId: string;
  inId: string;
  confirmed: boolean;
}

export interface PaybackLink {
  id: string;
  chargeId: string;
  paybackId: string;
  confirmed: boolean;
}

export interface Tag {
  id: string;
  name: string;
}

export interface TransactionQuery {
  text?: string;
  accountIds?: string[];
  categoryIds?: string[];
  tagIds?: string[];
  merchants?: string[];
  exceptAccountIds?: string[];
  exceptCategoryIds?: string[];
  exceptTagIds?: string[];
  exceptMerchants?: string[];
  minCents?: Cents;
  maxCents?: Cents;
  from?: IsoDate;
  to?: IsoDate;
  reviewed?: boolean;
  direction?: "in" | "out";
  unmatched?: boolean;
}

export interface SavedFilter {
  id: string;
  name: string;
  query: TransactionQuery;
}

export interface SinkingFund {
  categoryId: string;
  targetCents: Cents;
  dueDate: IsoDate;
}

export interface BudgetSettings {
  savingsTargetCents: Cents;
  offCategoryIds: string[];
  sinkingFunds: SinkingFund[];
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
  rejected?: boolean;
  confirmed?: true;
  source?: string;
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
  paybackCategoryId?: string;
  hide?: boolean;
}

export interface Rule {
  id: string;
  criteria: RuleCriteria;
  actions: RuleActions;
}

export interface Holding {
  accountId: string;
  symbol: string;
  quantity: number | null;
  valueCents: Cents | null;
  costBasisCents: Cents | null;
  securityId?: string;
}

export interface AccountBalance {
  accountId: string;
  balanceCents: Cents;
}

export interface DatedBalance extends AccountBalance {
  date: IsoDate;
  exact?: true;
}

export interface InvestmentFlow {
  accountId: string;
  date: IsoDate;
  amountCents: Cents;
}

export interface PricePoint {
  symbol: string;
  date: IsoDate;
  closeCents: Cents;
}

export interface NetWorthPoint {
  date: IsoDate;
  assetsCents: Cents;
  liabilitiesCents: Cents;
  accountCents?: Record<string, Cents>;
  backfilled?: string[];
  importedOn?: IsoDate;
  transfers?: ShownTransfer[];
  removed?: string[];
}

export interface TransferLeg {
  accountId: string;
  date: IsoDate;
  cents: Cents;
}

export interface OwnTransfer {
  out: TransferLeg;
  into: TransferLeg;
}

export interface ShownLeg extends TransferLeg {
  shown: IsoDate;
  since: IsoDate;
}

export interface ShownTransfer {
  out: ShownLeg;
  into: ShownLeg;
}

export interface NetWorthBandPoint extends NetWorthPoint {
  cashCents: Cents;
  investmentsCents: Cents;
  otherCents: Cents;
}

/** Counted money from before a snapshot's loaded rows. See `budget/older.ts`. */
export interface OlderSpend {
  /** The first loaded day. Every total is for money before it. */
  before: IsoDate;
  firstDate: IsoDate;
  /** Loaded rows that older rows net: each row's counted amount, or null when it does not count. */
  corrections?: Record<string, Cents | null>;
  unmatched?: string[];
  tied?: string[];
  claimable?: Transaction[];
  totals: Array<{
    month: IsoMonth;
    accountId: string;
    categoryId: string | null;
    /** A split line's row category, when it differs. Flexible views choose rows by it. */
    filedAs?: string | null;
    /** Never posted. Spending views count it, rollover does not. */
    pending?: true;
    cents: Cents;
    bill?: Cents;
  }>;
  days?: Array<OlderSpend["totals"][number] & { date: IsoDate }>;
  starts?: Array<{
    accountId: string;
    categoryId: string | null;
    date: IsoDate;
    paired?: boolean;
    part?: string | null;
  }>;
}

export interface Snapshot {
  asOf: IsoDate;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  older?: OlderSpend;
  budget: BudgetLine[];
  recurring: RecurringStream[];
  schedule?: ScheduleEntry[];
  rules: Rule[];
  holdings: Holding[];
  transferPairs?: TransferPair[];
  rejectedPairIds?: string[];
  paybackLinks?: PaybackLink[];
  mergedKeepIds?: string[];
  evidence?: Transaction[];
  serverJudged?: { groups: string[]; unposted: string[] };
  unpostedIds?: ReadonlySet<string>;
  movedLinkIds?: string[];
  tags?: Tag[];
  budgetSettings?: BudgetSettings;
  bufferTargetCents?: Cents;
  viewSettings?: {
    spendingChart: "flexible" | "difference";
    compareTo: "usual" | "previous" | "lastYear";
  };
  preferences?: Preferences;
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
  label?: string;
  link?: string;
}

export type Detector = (snapshot: Snapshot) => Insight[];

export interface SyncResult {
  source: SourceName;
  startedAt: IsoTimestamp;
  finishedAt: IsoTimestamp;
  ok: boolean;
  counts: Record<string, number>;
  error?: string;
}
