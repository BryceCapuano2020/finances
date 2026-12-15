import {
  type Account,
  type AccountMatch,
  type AccountTieOut,
  type BankRow,
  type MatchableAccount,
  type MatchableRow,
  matchAccounts,
  matchRows,
  type RowMatches,
} from "@finances/core";
import { toBankRow } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import type { PlaidItem } from "./items.ts";
import { mapAccounts, type PlaidAccount } from "./map.ts";
import { fetchChanges } from "./pages.ts";

interface MonarchRow {
  id: string;
  date: string;
  amount_cents: number;
  merchant: string;
  raw_description: string;
  pending: number;
}

export interface Fetched {
  accounts: Account[];
  rows: BankRow[];
  products: string[];
  historyReady: boolean;
}

export const fetchItem = async (api: PlaidApi, item: PlaidItem, now: Date): Promise<Fetched> => {
  const body = { access_token: item.accessToken };
  const [{ accounts }, { item: info }] = await Promise.all([
    api<{ accounts: PlaidAccount[] }>("/accounts/get", body),
    api<{ item: { products: string[] } }>("/item/get", body),
  ]);
  const products = item.products ?? info.products;
  const changes = products.includes("transactions")
    ? await fetchChanges(api, item.accessToken, null)
    : null;
  return {
    accounts: mapAccounts(accounts, item.institutionName, now.toISOString()),
    rows: changes?.upserts.map(toBankRow) ?? [],
    products,
    historyReady: changes?.historyReady ?? true,
  };
};

export const monarchAccounts = async (db: D1Database): Promise<MatchableAccount[]> =>
  (
    await db
      .prepare(
        `SELECT id, name, institution, type, mask, balance_cents FROM accounts
         WHERE source = 'monarch' AND closed_on IS NULL
           AND id NOT IN (SELECT monarch_account_id FROM plaid_account_links WHERE monarch_account_id IS NOT NULL)`,
      )
      .all<MatchableAccount>()
  ).results;

const monarchRows = async (db: D1Database, accountId: string): Promise<MatchableRow[]> =>
  (
    await db
      .prepare(
        "SELECT id, date, amount_cents, merchant, raw_description, pending FROM transactions WHERE account_id = ?",
      )
      .bind(accountId)
      .all<MonarchRow>()
  ).results.map((r) => ({ ...r, pending: r.pending === 1 }));

const matchable = (a: Account): MatchableAccount => ({
  id: a.id,
  name: a.name,
  institution: a.institution,
  type: a.type,
  mask: a.mask ?? null,
  balance_cents: a.balanceCents,
});

const tieOut = (
  account: Account,
  monarch: MatchableAccount,
  plaidRows: BankRow[],
  kept: MatchableRow[],
): AccountTieOut => {
  const since =
    kept
      .map((r) => r.date)
      .sort()
      .at(-1) ?? "";
  const after = plaidRows
    .filter((r) => !r.pending && r.date > since)
    .reduce((sum, r) => sum + r.amount_cents, 0);
  const difference = account.balanceCents - after - monarch.balance_cents;
  return { account: account.id, ties: difference === 0, difference_cents: difference };
};

export interface AccountPlan {
  account: Account;
  match: AccountMatch;
  rows: BankRow[];
  monarch: MatchableAccount | null;
  kept: MatchableRow[];
  matches: RowMatches | null;
  tieOut: AccountTieOut | null;
}

export const planAccount = async (
  db: D1Database,
  account: Account,
  match: AccountMatch,
  rows: BankRow[],
  monarch: MatchableAccount | null,
): Promise<AccountPlan> => {
  const own = rows.filter((r) => r.account_id === account.id);
  if (!monarch)
    return { account, match, rows: own, monarch, kept: [], matches: null, tieOut: null };
  const kept = await monarchRows(db, monarch.id);
  return {
    account,
    match,
    rows: own,
    monarch,
    kept,
    matches: matchRows(own, kept),
    tieOut: account.type === "investment" ? null : tieOut(account, monarch, own, kept),
  };
};

const proposed = (match: AccountMatch) => (match.kind === "sure" ? match.monarch : null);

type Brief = { id: string; date: string; merchant: string; amount_cents: number };

const briefs = (rows: Brief[], ids: string[]) => {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row
      ? [{ id, date: row.date, merchant: row.merchant, amountCents: row.amount_cents }]
      : [];
  });
};

const named = (match: AccountMatch, names: Map<string, string>) =>
  match.kind === "ambiguous"
    ? { ...match, candidates: match.candidates.map((id) => ({ id, name: names.get(id) ?? id })) }
    : match;

const summary =
  (names: Map<string, string>) =>
  ({ account, match, rows, monarch, kept, matches, tieOut }: AccountPlan) => ({
    plaidAccount: account.id,
    name: account.name,
    type: account.type,
    mask: account.mask ?? null,
    match: named(match, names),
    monarchAccount: monarch?.id ?? null,
    adopted: {
      sure: matches?.sure.length ?? 0,
      likely: (matches?.likely ?? []).map((p) => ({
        ...p,
        bank: briefs(rows, [p.plaid_id])[0] ?? null,
        ledger: briefs(kept, [p.monarch_id])[0] ?? null,
      })),
    },
    unmatched: {
      plaid: matches?.unmatched_plaid.length ?? 0,
      monarch: matches?.unmatched_monarch.length ?? 0,
      plaidRows: briefs(rows, matches?.unmatched_plaid ?? []),
      monarchRows: briefs(kept, matches?.unmatched_monarch ?? []),
    },
    olderMonarch: matches?.older_monarch.length ?? 0,
    newHistory: matches ? matches.history.length : rows.length,
    tieOut,
  });

export const reviewLink = async (api: PlaidApi, db: D1Database, item: PlaidItem, now: Date) => {
  const fetched = await fetchItem(api, item, now);
  const candidates = await monarchAccounts(db);
  const byId = new Map(candidates.map((m) => [m.id, m]));
  const matches = matchAccounts(fetched.accounts.map(matchable), candidates);
  const plans = await Promise.all(
    fetched.accounts.map((account, i) => {
      const match = matches[i] as AccountMatch;
      const monarch = byId.get(proposed(match) ?? "") ?? null;
      return planAccount(db, account, match, fetched.rows, monarch);
    }),
  );
  const names = new Map(candidates.map((m) => [m.id, m.name]));
  return {
    itemId: item.itemId,
    status: item.status,
    historyReady: fetched.historyReady,
    accounts: plans.map(summary(names)),
  };
};
