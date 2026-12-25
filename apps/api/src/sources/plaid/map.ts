import type {
  Account,
  AccountType,
  CategoryConfidence,
  Holding,
  Transaction,
} from "@finances/core";

export interface PlaidAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  mask?: string | null;
  type: string;
  subtype?: string | null;
  persistent_account_id?: string | null;
  balances: { current: number | null; available?: number | null; limit?: number | null };
}

export interface PlaidLocation {
  city?: string | null;
  region?: string | null;
  country?: string | null;
  lat?: number | null;
  lon?: number | null;
}

interface PlaidCounterparty {
  name: string;
  type: string;
  logo_url?: string | null;
  website?: string | null;
}

export interface PlaidTransaction {
  transaction_id: string;
  account_id: string;
  amount: number;
  date: string;
  authorized_date?: string | null;
  authorized_datetime?: string | null;
  datetime?: string | null;
  location?: PlaidLocation | null;
  payment_channel?: string | null;
  merchant_entity_id?: string | null;
  website?: string | null;
  original_description?: string | null;
  name: string;
  merchant_name?: string | null;
  pending: boolean;
  pending_transaction_id?: string | null;
  logo_url?: string | null;
  counterparties?: PlaidCounterparty[] | null;
  personal_finance_category?: {
    primary: string;
    detailed: string;
    confidence_level?: string | null;
  } | null;
}

export interface PlaidHolding {
  account_id: string;
  security_id: string;
  quantity?: number | null;
  institution_value?: number | null;
  cost_basis?: number | null;
  iso_currency_code?: string | null;
  unofficial_currency_code?: string | null;
}

export interface PlaidSecurity {
  security_id: string;
  ticker_symbol?: string | null;
  name?: string | null;
  type?: string | null;
  iso_currency_code?: string | null;
}

export const prefixed = (id: string) => `plaid:${id}`;
const toCents = (dollars: number) => Math.round(dollars * 100);
const negate = (cents: number) => 0 - cents;

const accountTypes: Record<string, AccountType> = {
  depository: "cash",
  credit: "credit",
  loan: "loan",
  investment: "investment",
  brokerage: "investment",
};

export const mapAccounts = (
  accounts: PlaidAccount[],
  institution: string,
  updatedAt: string,
): Account[] =>
  accounts.map((a) => {
    const type = accountTypes[a.type] ?? "other";
    // Only a bank account's spendable money is its balance. Elsewhere it is something else.
    const balance = a.balances.current ?? (type === "cash" ? a.balances.available : null);
    const cents = toCents(balance ?? 0);
    return {
      id: prefixed(a.account_id),
      source: "plaid",
      externalId: a.account_id,
      name: a.name,
      institution,
      ...(a.mask && { mask: a.mask }),
      ...(a.official_name && { officialName: a.official_name }),
      type,
      subtype: a.subtype ?? a.type,
      balanceCents: type === "credit" || type === "loan" ? negate(cents) : cents,
      ...(balance == null && { balanceMissing: "never" as const }),
      updatedAt,
    };
  });

const confidences: CategoryConfidence[] = ["very_high", "high", "medium", "low", "unknown"];

const confidenceOf = (level?: string | null) => confidences.find((c) => c === level?.toLowerCase());

export const mapTransaction = (t: PlaidTransaction): Transaction => {
  const category = t.personal_finance_category;
  const confidence = confidenceOf(category?.confidence_level);
  const counterparty = t.counterparties?.[0]?.name;
  return {
    id: prefixed(t.transaction_id),
    accountId: prefixed(t.account_id),
    date: t.authorized_date ?? t.date,
    amountCents: negate(toCents(t.amount)),
    merchant: t.merchant_name ?? t.name,
    rawDescription: t.name,
    categoryId: null,
    ...(category && { providerCategory: category.detailed }),
    ...(confidence && { categoryConfidence: confidence }),
    ...(t.logo_url && { logoUrl: t.logo_url }),
    ...(counterparty && { counterparty }),
    notes: "",
    pending: t.pending,
    reviewed: false,
  };
};

const add = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

const foreign = (h: PlaidHolding) =>
  !!h.unofficial_currency_code || (h.iso_currency_code ?? "USD") !== "USD";

const optionName = (option: PlaidSecurity, all: PlaidSecurity[]) => {
  if (option.type !== "derivative" || !option.name) return undefined;
  const shared = all.some((s) => s !== option && s.name === option.name);
  return shared && option.ticker_symbol ? `${option.name} ${option.ticker_symbol}` : option.name;
};

export const mapHoldings = (
  holdings: PlaidHolding[],
  securities: PlaidSecurity[],
): Map<string, Holding[]> => {
  const byId = new Map(
    securities.map((s) => [s.security_id, { ...s, name: s.name?.trim() || null }]),
  );
  const named = [...byId.values()];
  const byAccount = new Map<string, Map<string, Holding>>();
  const unnamed = new Map<string, string>();
  const placeholder = (id: string) => {
    const label = unnamed.get(id) ?? `Unnamed holding${unnamed.size ? ` ${unnamed.size + 1}` : ""}`;
    unnamed.set(id, label);
    return label;
  };
  for (const h of [...holdings].sort((a, b) => a.security_id.localeCompare(b.security_id))) {
    const security = byId.get(h.security_id);
    const currency = security?.iso_currency_code ?? "USD";
    const ticker = security?.ticker_symbol || undefined;
    const symbol =
      security?.type === "cash" && (!ticker || ticker === currency)
        ? `CUR:${currency}`
        : ((security && optionName(security, named)) ??
          ticker ??
          security?.name ??
          placeholder(h.security_id));
    const accountId = prefixed(h.account_id);
    const symbols = byAccount.get(accountId) ?? new Map<string, Holding>();
    const next = {
      accountId,
      symbol,
      quantity: h.quantity ?? null,
      valueCents: h.institution_value == null || foreign(h) ? null : toCents(h.institution_value),
      costBasisCents: h.cost_basis == null || foreign(h) ? null : toCents(h.cost_basis),
      ...(unnamed.has(h.security_id) && { securityId: h.security_id }),
    };
    const known = symbols.get(symbol);
    symbols.set(
      symbol,
      known
        ? {
            ...known,
            quantity: add(known.quantity, next.quantity),
            valueCents: add(known.valueCents, next.valueCents),
            costBasisCents: add(known.costBasisCents, next.costBasisCents),
          }
        : next,
    );
    byAccount.set(accountId, symbols);
  }
  return new Map([...byAccount].map(([id, symbols]) => [id, [...symbols.values()]]));
};
