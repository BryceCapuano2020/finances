import type {
  Account,
  AccountType,
  BudgetLine,
  BudgetSettings,
  Cadence,
  Category,
  CategoryConfidence,
  CategoryKind,
  Cents,
  Holding,
  Insight,
  InsightKind,
  PaybackLink,
  RecurringStream,
  Rule,
  SavedFilter,
  Severity,
  Snapshot,
  SourceName,
  SyncResult,
  Tag,
  Transaction,
  TransferPair,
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
  balance_missing?: "stale" | "never" | null;
  updated_at: string;
  opened_on?: string | null;
  closed_on: string | null;
  replaced_by?: string | null;
  part_of: string | null;
  part_cents: number | null;
  part_on: string | null;
  disconnected?: number;
  bank_last_reported_on: string | null;
  mask: string | null;
  official_name: string | null;
  user_name: string | null;
  hidden: number;
  holdings_read_on?: string | null;
  holdings_missed?: "loading" | "failed" | null;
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
  default_name?: string | null;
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
  category_confidence: CategoryConfidence | null;
  logo_url: string | null;
  counterparty: string | null;
  tag_ids_json: string;
  count_as_spending: number | null;
  source_merchant: string | null;
  bank_merchant: string | null;
  splits_json: string | null;
  category_from_user: number;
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
  source?: string;
  decision?: string | null;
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
  quantity_unknown?: number;
  value_unknown?: number;
  security_id?: string | null;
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
  ...(r.balance_missing ? { balanceMissing: r.balance_missing } : {}),
  updatedAt: r.updated_at,
  ...(r.closed_on ? { closedOn: r.closed_on } : {}),
  ...(r.opened_on ? { openedOn: r.opened_on } : {}),
  ...(r.replaced_by ? { replacedById: r.replaced_by } : {}),
  ...(r.part_of
    ? { partOf: r.part_of, partCents: r.part_cents ?? 0, partOn: r.part_on ?? "" }
    : {}),
  ...(r.disconnected ? { disconnected: true } : {}),
  ...(r.bank_last_reported_on ? { bankLastReportedOn: r.bank_last_reported_on } : {}),
  ...(r.mask ? { mask: r.mask } : {}),
  ...(r.official_name ? { officialName: r.official_name } : {}),
  ...(r.user_name ? { userName: r.user_name } : {}),
  ...(r.hidden ? { hidden: true } : {}),
  ...(r.holdings_read_on ? { holdingsReadOn: r.holdings_read_on } : {}),
  ...(r.holdings_missed ? { holdingsMissed: r.holdings_missed } : {}),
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
  ...(r.default_name ? { defaultName: r.default_name } : {}),
});

export const toTransaction = (r: TransactionRow): Transaction => {
  const tagIds: string[] = r.tag_ids_json === "[]" ? [] : JSON.parse(r.tag_ids_json);
  return {
    id: r.id,
    accountId: r.account_id,
    date: r.date,
    amountCents: r.amount_cents,
    merchant: r.merchant,
    rawDescription: r.raw_description,
    categoryId: r.category_id,
    ...(r.category_from_user === 1 ? { categoryFromUser: true } : {}),
    ...(r.provider_category ? { providerCategory: r.provider_category } : {}),
    ...(r.category_confidence ? { categoryConfidence: r.category_confidence } : {}),
    ...(r.logo_url ? { logoUrl: r.logo_url } : {}),
    ...(r.counterparty ? { counterparty: r.counterparty } : {}),
    ...(tagIds.length ? { tagIds } : {}),
    ...(r.count_as_spending === null ? {} : { countAsSpending: r.count_as_spending === 1 }),
    ...(r.source_merchant === null ? {} : { sourceMerchant: r.source_merchant }),
    ...(r.bank_merchant === null ? {} : { bankMerchant: r.bank_merchant }),
    ...(r.splits_json ? { splits: JSON.parse(r.splits_json) } : {}),
    notes: r.notes,
    pending: r.pending === 1,
    reviewed: r.reviewed === 1,
  };
};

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
  ...(r.source ? { source: r.source } : {}),
  ...(r.decision === "rejected" ? { rejected: true } : {}),
  ...(r.decision === "confirmed" ? { confirmed: true as const } : {}),
});

export const toRule = (r: RuleRow): Rule => ({
  id: r.id,
  criteria: JSON.parse(r.criteria_json),
  actions: JSON.parse(r.actions_json),
});

export const toHolding = (r: HoldingRow): Holding => ({
  accountId: r.account_id,
  symbol: r.symbol,
  quantity: r.quantity_unknown ? null : r.quantity,
  valueCents: r.value_unknown ? null : r.value_cents,
  costBasisCents: r.cost_basis_cents,
  ...(r.security_id && { securityId: r.security_id }),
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

export interface TagRow {
  id: string;
  name: string;
}

export interface TransferPairRow {
  id: string;
  out_id: string;
  in_id: string;
  confirmed: number;
}

export interface PaybackLinkRow {
  id: string;
  charge_id: string;
  payback_id: string;
  confirmed: number;
}

export interface SavedFilterRow {
  id: string;
  name: string;
  query_json: string;
}

export interface BudgetSettingsRow {
  savings_target_cents: number;
  off_category_ids_json: string;
  sinking_funds_json: string;
  buffer_target_cents: number | null;
}

export const toTag = (r: TagRow): Tag => ({ id: r.id, name: r.name });

export const toTransferPair = (r: TransferPairRow): TransferPair => ({
  id: r.id,
  outId: r.out_id,
  inId: r.in_id,
  confirmed: r.confirmed === 1,
});

export const toPaybackLink = (r: PaybackLinkRow): PaybackLink => ({
  id: r.id,
  chargeId: r.charge_id,
  paybackId: r.payback_id,
  confirmed: r.confirmed === 1,
});

export const toSavedFilter = (r: SavedFilterRow): SavedFilter => ({
  id: r.id,
  name: r.name,
  query: JSON.parse(r.query_json),
});

export type ViewSettings = NonNullable<Snapshot["viewSettings"]>;

export type StoredBudgetSettings = BudgetSettings & { bufferTargetCents?: Cents };
export type BudgetSettingsInput = BudgetSettings & { bufferTargetCents?: Cents | null };

const emptyBudgetSettings: StoredBudgetSettings = {
  savingsTargetCents: 0,
  offCategoryIds: [],
  sinkingFunds: [],
};

export const toBudgetSettings = (r: BudgetSettingsRow | null): StoredBudgetSettings =>
  r
    ? {
        savingsTargetCents: r.savings_target_cents,
        offCategoryIds: JSON.parse(r.off_category_ids_json),
        sinkingFunds: JSON.parse(r.sinking_funds_json),
        ...(r.buffer_target_cents === null ? {} : { bufferTargetCents: r.buffer_target_cents }),
      }
    : emptyBudgetSettings;
