import type {
  Account,
  AccountType,
  Cadence,
  CategoryConfidence,
  Holding,
  RecurringStream,
  Transaction,
} from "@finances/core";

export interface PlaidAccount {
  account_id: string;
  name: string;
  official_name?: string | null;
  type: string;
  subtype?: string | null;
  balances: { current: number | null; available?: number | null };
}

export interface PlaidTransaction {
  transaction_id: string;
  account_id: string;
  amount: number;
  date: string;
  name: string;
  merchant_name?: string | null;
  pending: boolean;
  pending_transaction_id?: string | null;
  logo_url?: string | null;
  counterparties?: { name: string; type: string }[] | null;
  personal_finance_category?: {
    primary: string;
    detailed: string;
    confidence_level?: string | null;
  } | null;
}

export interface PlaidStream {
  stream_id: string;
  account_id: string;
  description: string;
  merchant_name?: string | null;
  frequency: string;
  average_amount: { amount: number };
  last_date?: string | null;
  predicted_next_date?: string | null;
  is_active?: boolean;
  status?: string;
}

export interface PlaidHolding {
  account_id: string;
  security_id: string;
  quantity: number;
  institution_value: number;
  cost_basis?: number | null;
}

export interface PlaidSecurity {
  security_id: string;
  ticker_symbol?: string | null;
  name?: string | null;
}

const prefixed = (id: string) => `plaid:${id}`;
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
    const cents = toCents(a.balances.current ?? a.balances.available ?? 0);
    return {
      id: prefixed(a.account_id),
      source: "plaid",
      externalId: a.account_id,
      name: a.name,
      institution,
      type,
      subtype: a.subtype ?? a.type,
      balanceCents: type === "credit" || type === "loan" ? negate(cents) : cents,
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
    date: t.date,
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

const cadences: Record<string, Cadence> = {
  WEEKLY: "weekly",
  BIWEEKLY: "biweekly",
  SEMI_MONTHLY: "semimonthly",
  MONTHLY: "monthly",
  ANNUALLY: "annual",
};

export const mapRecurring = (streams: PlaidStream[]): RecurringStream[] =>
  streams.flatMap((s) => {
    const cadence = cadences[s.frequency];
    if (!cadence || s.is_active === false || s.status === "TOMBSTONED") return [];
    return [
      {
        id: prefixed(s.stream_id),
        merchant: s.merchant_name ?? s.description,
        cadence,
        amountCents: negate(toCents(s.average_amount.amount)),
        accountId: prefixed(s.account_id),
        categoryId: null,
        lastDate: s.last_date ?? null,
        nextDate: s.predicted_next_date ?? null,
      },
    ];
  });

const addCost = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

export const mapHoldings = (
  holdings: PlaidHolding[],
  securities: PlaidSecurity[],
): Map<string, Holding[]> => {
  const byId = new Map(securities.map((s) => [s.security_id, s]));
  const byAccount = new Map<string, Map<string, Holding>>();
  for (const h of holdings) {
    const security = byId.get(h.security_id);
    const symbol = security?.ticker_symbol ?? security?.name ?? h.security_id;
    const accountId = prefixed(h.account_id);
    const symbols = byAccount.get(accountId) ?? new Map<string, Holding>();
    const next = {
      accountId,
      symbol,
      quantity: h.quantity,
      valueCents: toCents(h.institution_value),
      costBasisCents: h.cost_basis == null ? null : toCents(h.cost_basis),
    };
    const known = symbols.get(symbol);
    symbols.set(
      symbol,
      known
        ? {
            ...known,
            quantity: known.quantity + next.quantity,
            valueCents: known.valueCents + next.valueCents,
            costBasisCents: addCost(known.costBasisCents, next.costBasisCents),
          }
        : next,
    );
    byAccount.set(accountId, symbols);
  }
  return new Map([...byAccount].map(([id, symbols]) => [id, [...symbols.values()]]));
};

export const pendingMoves = (rows: PlaidTransaction[]) =>
  rows.flatMap((t) =>
    t.pending_transaction_id
      ? [{ from: prefixed(t.pending_transaction_id), to: prefixed(t.transaction_id) }]
      : [],
  );
