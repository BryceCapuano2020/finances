import {
  type Account,
  type AccountMatch,
  type AccountTieOut,
  accountTieOut,
  type BankRow,
  currentNetWorth,
  linkFigures,
  type MatchableAccount,
  type MatchableRow,
  matchAccounts,
  matchRows,
  type RowMatches,
} from "@finances/core";
import { firstBalances, lastBalances } from "../../db/first-balances.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { toBankRow } from "./bank-rows.ts";
import type { PlaidApi } from "./client.ts";
import { accountDetailsById } from "./details.ts";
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
  details: ReturnType<typeof accountDetailsById>;
}

export const fetchAccounts = async (api: PlaidApi, item: PlaidItem, now: Date) => {
  const { accounts } = await api<{ accounts: PlaidAccount[] }>("/accounts/get", {
    access_token: item.accessToken,
  });
  return mapAccounts(accounts, item.institutionName, now.toISOString());
};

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
    details: accountDetailsById(accounts),
  };
};

// Accounts whose history a new link can take over: imported ones, ones left closed when their
// connection was removed, and open ones their bank has stopped listing.
const UNLISTED = "source = 'plaid' AND closed_on IS NULL AND bank_last_reported_on IS NOT NULL";

const EARLIER = `SELECT id, name, institution, type, mask, balance_cents, (${UNLISTED}) AS unlisted
  FROM accounts WHERE (source = 'monarch' OR (${UNLISTED}) OR (source = 'plaid'
    AND closed_on IS NOT NULL AND id NOT IN (SELECT account_id FROM plaid_item_accounts)))`;

export const openEarlierAccounts = async (db: D1Database): Promise<MatchableAccount[]> =>
  (
    await db
      .prepare(
        `${EARLIER} AND (source = 'plaid' OR closed_on IS NULL)
           AND id NOT IN (SELECT monarch_account_id FROM plaid_account_links WHERE monarch_account_id IS NOT NULL)
           AND id NOT IN (SELECT part_of FROM accounts WHERE part_of IS NOT NULL)`,
      )
      .all<MatchableAccount>()
  ).results;

export const openWholes = async (db: D1Database): Promise<{ id: string; name: string }[]> =>
  (
    await db
      .prepare(
        `SELECT id, COALESCE(user_name, name) AS name FROM accounts
         WHERE source = 'monarch' AND closed_on IS NULL AND type = 'investment'
           AND id NOT IN (SELECT monarch_account_id FROM plaid_account_links WHERE monarch_account_id IS NOT NULL)
         ORDER BY name, id`,
      )
      .all<{ id: string; name: string }>()
  ).results;

export const allEarlierAccounts = async (db: D1Database): Promise<MatchableAccount[]> =>
  (await db.prepare(EARLIER).all<MatchableAccount>()).results;

const linkedMonarch = async (db: D1Database, plaidIds: string[]) =>
  new Map(
    (
      await db
        .prepare(
          `SELECT l.plaid_account_id AS plaid, a.id, a.name, a.institution, a.type, a.mask, a.balance_cents
           FROM plaid_account_links l JOIN accounts a ON a.id = l.monarch_account_id
           WHERE l.plaid_account_id IN (SELECT value FROM json_each(?))`,
        )
        .bind(JSON.stringify(plaidIds))
        .all<MatchableAccount & { plaid: string }>()
    ).results.map(({ plaid, ...account }) => [plaid, account]),
  );

const monarchRows = async (db: D1Database, accountId: string): Promise<MatchableRow[]> =>
  (
    await db
      .prepare(
        "SELECT id, date, amount_cents, merchant, raw_description, pending FROM transactions WHERE account_id = ?",
      )
      .bind(accountId)
      .all<MonarchRow>()
  ).results.map((r) => ({ ...r, pending: r.pending === 1 }));

export const matchable = (a: Account): MatchableAccount => ({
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
): AccountTieOut =>
  accountTieOut({
    account: account.id,
    since:
      kept
        .map((r) => r.date)
        .sort()
        .at(-1) ?? "",
    ledger_cents: monarch.balance_cents,
    bank_cents: account.balanceCents,
    rows: plaidRows,
  });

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
    tieOut:
      account.type === "investment" || account.balanceMissing
        ? null
        : tieOut(account, monarch, own, kept),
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

export const replacingFigures = async (db: D1Database) => {
  const [offered, accounts] = await Promise.all([openWholes(db), d1Ledger(db).accounts()]);
  const ids = offered.map((w) => w.id);
  const [since, days] = await Promise.all([firstBalances(db, ids), lastBalances(db, ids)]);
  return {
    netWorthCents: currentNetWorth(accounts),
    earlierCents: Object.fromEntries(
      accounts.map((a) => [a.id, a.hidden ? null : a.closedOn ? 0 : a.balanceCents]),
    ),
    wholes: offered.map((whole) => ({
      ...whole,
      cents: accounts.find((a) => a.id === whole.id)?.balanceCents ?? 0,
      since: since.find((b) => b.account === whole.id)?.day ?? null,
      asOf: days.find((b) => b.account === whole.id)?.day ?? null,
      counted: accounts
        .filter((a) => a.partOf === whole.id)
        .map((a) => ({ name: a.name, cents: a.partCents ?? 0, on: a.partOn ?? "" })),
    })),
  };
};

export const awaitedInvestments = async (db: D1Database, itemId: string, listed: Account[]) => {
  const { results } = await db
    .prepare(
      `SELECT id FROM accounts UNION SELECT account_id FROM plaid_held_accounts
       WHERE item_id = ? AND dismissed_at IS NOT NULL`,
    )
    .bind(itemId)
    .all<{ id: string }>();
  const settled = new Set(results.map((r) => r.id));
  return listed
    .filter((a) => a.type === "investment" && a.balanceMissing && !settled.has(a.id))
    .map((a) => a.name);
};

const summary =
  (names: Map<string, string>) =>
  ({ account, match, rows, monarch, kept, matches, tieOut }: AccountPlan) => ({
    plaidAccount: account.id,
    name: account.name,
    type: account.type,
    mask: account.mask ?? null,
    cents: account.balanceMissing ? null : account.balanceCents,
    ...(account.balanceMissing && { balanceMissing: true }),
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
    figures: linkFigures(matches, rows.length),
    tieOut,
  });

export const reviewLink = async (
  api: PlaidApi,
  db: D1Database,
  item: PlaidItem,
  now: Date,
  only?: Set<string>,
) => {
  const fetched = await fetchItem(api, item, now);
  const listed = fetched.accounts;
  if (only) fetched.accounts = fetched.accounts.filter((a) => only.has(a.id));
  const linked = await linkedMonarch(
    db,
    fetched.accounts.map((a) => a.id),
  );
  const open = await openEarlierAccounts(db);
  const candidates = [...open, ...linked.values()];
  const byId = new Map(candidates.map((m) => [m.id, m]));
  const matches = matchAccounts(fetched.accounts.map(matchable), open);
  const plans = await Promise.all(
    fetched.accounts.map((account, i) => {
      const kept = linked.get(account.id);
      const match: AccountMatch = kept
        ? { kind: "sure", plaid: account.id, monarch: kept.id }
        : (matches[i] as AccountMatch);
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
    ...(await replacingFigures(db)),
    awaiting: await awaitedInvestments(db, item.itemId, listed),
  };
};
