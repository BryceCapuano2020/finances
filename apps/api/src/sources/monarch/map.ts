import type {
  Account,
  AccountType,
  BudgetLine,
  Cadence,
  Category,
  CategoryKind,
  Goal,
  NetWorthPoint,
  RecurringStream,
  Rule,
  RuleCriteria,
  Transaction,
  Variability,
} from "@finances/core";
import { cents, collectKey, findArray, list, num, rec, str } from "./json.ts";

export const SOURCE_PREFIX = "monarch:";
export const prefixed = (id: unknown) => `${SOURCE_PREFIX}${str(id)}`;
const prefixedOrNull = (id: unknown) => (str(id) === "" ? null : prefixed(id));

export const accountType = (raw: string): AccountType => {
  const t = raw.toLowerCase();
  if (/checking|savings|cash/.test(t)) return "cash";
  if (/credit/.test(t)) return "credit";
  if (/brokerage|ira|401|403|retirement|roth|investment|pension/.test(t)) return "investment";
  if (/loan|mortgage/.test(t)) return "loan";
  return "other";
};

export const mapAccounts = (raw: unknown, updatedAt: string): Account[] =>
  findArray(raw, "accounts")
    .map(rec)
    .filter((a) => str(a.id) !== "")
    .map((a) => {
      const subtype = str(a.type) || str(rec(a.type).name);
      const institution = rec(a.institution);
      return {
        id: prefixed(a.id),
        source: "monarch",
        externalId: str(a.id),
        name: str(a.name),
        institution: typeof a.institution === "string" ? a.institution : str(institution.name),
        type: accountType(subtype),
        subtype,
        balanceCents: cents(a.balance ?? a.current_balance),
        updatedAt,
      };
    });

const kinds: CategoryKind[] = ["income", "expense", "transfer"];
const variabilities: Variability[] = ["fixed", "flexible", "non_monthly"];

export const mapCategories = (raw: unknown): Category[] =>
  list(rec(raw).category_groups).flatMap((g) => {
    const group = rec(g);
    const kind = kinds.find((k) => k === str(group.type).toLowerCase()) ?? "expense";
    return list(group.categories)
      .map(rec)
      .filter((c) => str(c.id) !== "")
      .map((c) => ({
        id: prefixed(c.id),
        name: str(c.name),
        group: str(group.name),
        kind,
        variability: variabilities.find((v) => v === str(c.budget_variability)) ?? null,
        rollover: c.has_rollover === true,
        emoji: str(c.icon),
        disabled: c.is_disabled === true,
      }));
  });

export const categoryIdsByName = (categories: Category[]) =>
  new Map(categories.map((c) => [c.name.toLowerCase(), c.id] as const).reverse());

export const accountIdsByName = (accounts: Account[]) =>
  new Map(accounts.map((a) => [a.name.toLowerCase(), a.id] as const).reverse());

export interface TransactionPage {
  items: unknown[];
  nextOffset: number | null;
}

export const transactionPage = (raw: unknown): TransactionPage => ({
  items: findArray(raw, "transactions"),
  nextOffset: num(rec(raw).next_offset),
});

const merchantName = (t: Record<string, unknown>) =>
  typeof t.merchant === "string"
    ? t.merchant
    : str(rec(t.merchant).name) || str(t.merchant_name) || str(t.description);

export const mapTransactions = (
  items: unknown[],
  accountIds: ReadonlySet<string>,
  categoryIds: ReadonlySet<string>,
): Transaction[] =>
  items
    .map(rec)
    .map((t): Transaction | null => {
      const accountId = prefixedOrNull(t.account_id ?? rec(t.account).id);
      const date = str(t.date).slice(0, 10);
      if (str(t.id) === "" || date === "" || !accountId || !accountIds.has(accountId)) return null;
      const category = prefixedOrNull(t.category_id ?? rec(t.category).id);
      const reviewed =
        typeof t.needs_review === "boolean"
          ? !t.needs_review
          : typeof t.reviewed === "boolean"
            ? t.reviewed
            : true;
      return {
        id: prefixed(t.id),
        accountId,
        date,
        amountCents: cents(t.amount),
        merchant: merchantName(t),
        rawDescription: str(t.original_statement ?? t.plaid_name ?? t.raw_description),
        categoryId: category && categoryIds.has(category) ? category : null,
        notes: str(t.notes),
        pending: t.pending === true || t.is_pending === true,
        reviewed,
      };
    })
    .filter((t): t is Transaction => t !== null);

export const mapBudget = (
  raw: unknown,
  categoryIdByName: ReadonlyMap<string, string>,
  categoryIds: ReadonlySet<string>,
): Map<string, BudgetLine[]> => {
  const byMonth = new Map<string, BudgetLine[]>();
  for (const entry of findArray(raw, "data").map(rec)) {
    const label = str(entry.category ?? rec(entry.category).name);
    const named = categoryIdByName.get(label.toLowerCase());
    const direct = prefixed(entry.category_id ?? label);
    const categoryId = named ?? (categoryIds.has(direct) ? direct : null);
    const month = str(entry.month).slice(0, 7);
    if (!categoryId || month === "") continue;
    byMonth.set(month, [
      ...(byMonth.get(month) ?? []),
      {
        month,
        categoryId,
        plannedCents: cents(entry.budget_amount ?? entry.planned_amount),
        rolloverCents: cents(entry.rollover_amount),
      },
    ]);
  }
  return byMonth;
};

const cadences: Record<string, Cadence> = {
  weekly: "weekly",
  biweekly: "biweekly",
  every_two_weeks: "biweekly",
  semimonthly: "semimonthly",
  semi_monthly: "semimonthly",
  twice_a_month: "semimonthly",
  monthly: "monthly",
  quarterly: "quarterly",
  annual: "annual",
  annually: "annual",
  yearly: "annual",
};

export const cadenceOf = (raw: unknown): Cadence | null =>
  cadences[str(raw).toLowerCase().replaceAll(/[\s-]/g, "_")] ?? null;

export const mapRecurring = (
  raw: unknown,
  accountIdByName: ReadonlyMap<string, string>,
  categoryIdByName: ReadonlyMap<string, string>,
): RecurringStream[] => {
  const seen = new Set<string>();
  const streams: RecurringStream[] = [];
  for (const s of collectKey(raw, "recurring_transaction_streams").map(rec)) {
    const cadence = cadenceOf(s.frequency);
    const id = str(s.stream_id ?? s.id);
    if (!cadence || id === "" || seen.has(id)) continue;
    seen.add(id);
    streams.push({
      id: prefixed(id),
      merchant: typeof s.merchant === "string" ? s.merchant : str(rec(s.merchant).name),
      cadence,
      amountCents: cents(s.amount),
      accountId: accountIdByName.get(str(s.account).toLowerCase()) ?? null,
      categoryId: categoryIdByName.get(str(s.category).toLowerCase()) ?? null,
      lastDate: str(s.last_paid_date) || null,
      nextDate: str(s.next_forecasted_date) || null,
    });
  }
  return streams;
};

export const mapGoals = (raw: unknown): Goal[] =>
  findArray(raw, "goals")
    .map(rec)
    .filter((g) => str(g.id) !== "")
    .map((g) => ({
      id: prefixed(g.id),
      name: str(g.name),
      targetCents: cents(g.target_amount),
      currentCents: cents(g.current_amount),
      monthlyPlannedCents: cents(g.monthly_contribution ?? g.planned_monthly_contribution),
    }));

const amountOps = ["eq", "gt", "lt", "between"] as const;

const ruleCriteria = (c: Record<string, unknown>): RuleCriteria => {
  const out: RuleCriteria = {};
  const merchant = rec(list(c.merchant_name_criteria)[0]);
  if (str(merchant.value) !== "")
    out.merchant = {
      op: str(merchant.operator).toLowerCase() === "eq" ? "eq" : "contains",
      value: str(merchant.value),
    };
  const statement = list(c.original_statement_criteria)[0] ?? c.original_statement_criteria;
  const statementValue = typeof statement === "string" ? statement : str(rec(statement).value);
  if (statementValue !== "") out.statementContains = statementValue;
  const amount = rec(c.amount);
  const op = amountOps.find((o) => o === str(amount.operator).toLowerCase());
  const range = list(amount.value_range);
  if (op) {
    out.amount =
      op === "between"
        ? { op, cents: cents(range[0]), toCents: cents(range[1]) }
        : { op, cents: cents(amount.value) };
  }
  const accounts = list(c.account_ids).map(prefixed);
  if (accounts.length > 0) out.accountIds = accounts;
  return out;
};

export const mapRules = (raw: unknown): Rule[] =>
  findArray(raw, "rules")
    .map(rec)
    .filter((r) => str(r.id) !== "")
    .map((r) => {
      const a = rec(r.actions);
      const tags = list(a.add_tag_names).map(str).filter(Boolean);
      return {
        id: prefixed(r.id),
        criteria: ruleCriteria(rec(r.criteria)),
        actions: {
          ...(str(a.set_category_id) && { setCategoryId: prefixed(a.set_category_id) }),
          ...(str(a.set_merchant_name) && { setMerchant: str(a.set_merchant_name) }),
          ...(tags.length > 0 && { addTags: tags }),
          ...(str(a.link_goal_id) && { linkGoalId: prefixed(a.link_goal_id) }),
        },
      };
    });

export const mapNetWorth = (raw: unknown): NetWorthPoint[] =>
  findArray(raw, "snapshots")
    .map(rec)
    .filter((p) => str(p.date) !== "")
    .map((p) => ({
      date: str(p.date).slice(0, 10),
      assetsCents: cents(p.assets_balance),
      liabilitiesCents: cents(p.liabilities_balance),
    }));
