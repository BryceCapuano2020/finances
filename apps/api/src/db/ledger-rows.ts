import type {
  Account,
  AccountType,
  BudgetLine,
  Cadence,
  Category,
  CategoryKind,
  Goal,
  Holding,
  Insight,
  InsightKind,
  NetWorthPoint,
  RecurringStream,
  Rule,
  Severity,
  SourceName,
  SyncResult,
  Transaction,
  Variability,
} from "@finances/core";

export const flag = (value: boolean) => (value ? 1 : 0);

export interface AccountRow {
  id: string;
  source: SourceName;
  external_id: string;
  name: string;
  institution: string;
  type: AccountType;
  subtype: string;
  balance_cents: number;
  updated_at: string;
}

export interface CategoryRow {
  id: string;
  name: string;
  grp: string;
  kind: CategoryKind;
  variability: Variability | null;
  rollover: number;
  emoji: string;
  disabled: number;
}

export interface TransactionRow {
  id: string;
  account_id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  raw_description: string;
  category_id: string | null;
  provider_category: string | null;
  notes: string;
  pending: number;
  reviewed: number;
}

export interface BudgetLineRow {
  month: string;
  category_id: string;
  planned_cents: number;
  rollover_cents: number;
}

export interface RecurringRow {
  id: string;
  merchant: string;
  cadence: Cadence;
  amount_cents: number;
  account_id: string | null;
  category_id: string | null;
  last_date: string | null;
  next_date: string | null;
}

export interface GoalRow {
  id: string;
  name: string;
  target_cents: number;
  current_cents: number;
  monthly_planned_cents: number;
}

export interface RuleRow {
  id: string;
  criteria_json: string;
  actions_json: string;
}

export interface HoldingRow {
  account_id: string;
  symbol: string;
  quantity: number;
  value_cents: number;
  cost_basis_cents: number | null;
}

export interface NetWorthRow {
  date: string;
  assets_cents: number;
  liabilities_cents: number;
}

export interface InsightRow {
  key: string;
  kind: InsightKind;
  severity: Severity;
  title: string;
  detail: string;
  figures_json: string;
  subject_ids_json: string;
}

export interface SyncRunRow {
  source: SourceName;
  started_at: string;
  finished_at: string;
  ok: number;
  counts_json: string;
  error: string | null;
}

export const toAccount = (r: AccountRow): Account => ({
  id: r.id,
  source: r.source,
  externalId: r.external_id,
  name: r.name,
  institution: r.institution,
  type: r.type,
  subtype: r.subtype,
  balanceCents: r.balance_cents,
  updatedAt: r.updated_at,
});

export const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  group: r.grp,
  kind: r.kind,
  variability: r.variability,
  rollover: r.rollover === 1,
  emoji: r.emoji,
  disabled: r.disabled === 1,
});

export const toTransaction = (r: TransactionRow): Transaction => ({
  id: r.id,
  accountId: r.account_id,
  date: r.date,
  amountCents: r.amount_cents,
  merchant: r.merchant,
  rawDescription: r.raw_description,
  categoryId: r.category_id,
  ...(r.provider_category ? { providerCategory: r.provider_category } : {}),
  notes: r.notes,
  pending: r.pending === 1,
  reviewed: r.reviewed === 1,
});

export const toBudgetLine = (r: BudgetLineRow): BudgetLine => ({
  month: r.month,
  categoryId: r.category_id,
  plannedCents: r.planned_cents,
  rolloverCents: r.rollover_cents,
});

export const toStream = (r: RecurringRow): RecurringStream => ({
  id: r.id,
  merchant: r.merchant,
  cadence: r.cadence,
  amountCents: r.amount_cents,
  accountId: r.account_id,
  categoryId: r.category_id,
  lastDate: r.last_date,
  nextDate: r.next_date,
});

export const toGoal = (r: GoalRow): Goal => ({
  id: r.id,
  name: r.name,
  targetCents: r.target_cents,
  currentCents: r.current_cents,
  monthlyPlannedCents: r.monthly_planned_cents,
});

export const toRule = (r: RuleRow): Rule => ({
  id: r.id,
  criteria: JSON.parse(r.criteria_json),
  actions: JSON.parse(r.actions_json),
});

export const toHolding = (r: HoldingRow): Holding => ({
  accountId: r.account_id,
  symbol: r.symbol,
  quantity: r.quantity,
  valueCents: r.value_cents,
  costBasisCents: r.cost_basis_cents,
});

export const toNetWorthPoint = (r: NetWorthRow): NetWorthPoint => ({
  date: r.date,
  assetsCents: r.assets_cents,
  liabilitiesCents: r.liabilities_cents,
});

export const toInsight = (r: InsightRow): Insight => ({
  key: r.key,
  kind: r.kind,
  severity: r.severity,
  title: r.title,
  detail: r.detail,
  figures: JSON.parse(r.figures_json),
  subjectIds: JSON.parse(r.subject_ids_json),
});

export const toSyncResult = (r: SyncRunRow): SyncResult => ({
  source: r.source,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  ok: r.ok === 1,
  counts: JSON.parse(r.counts_json),
  ...(r.error === null ? {} : { error: r.error }),
});
