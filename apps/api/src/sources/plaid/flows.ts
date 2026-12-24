import { addDays, type InvestmentFlow, type IsoDate } from "@finances/core";
import type { PlaidApi } from "./client.ts";

const PAGE_SIZE = 500;
const WINDOW_DAYS = 730;
const OVERLAP_DAYS = 30;
const GOOD_READ_DAYS = 7;

export interface PlaidInvestmentTransaction {
  investment_transaction_id: string;
  account_id: string;
  date: string;
  amount: number | null;
  quantity: number | null;
  type: string | null;
  subtype: string | null;
}

interface StoredFlow extends InvestmentFlow {
  plaidId: string;
}

const CASH_IN = new Set(["contribution", "deposit"]);
const CASH_OUT = new Set(["withdrawal", "distribution"]);

const flowCents = (t: PlaidInvestmentTransaction): number | null => {
  if (t.amount === null || t.amount === 0) return null;
  if (t.type === "cash" && t.subtype !== null) {
    if (CASH_IN.has(t.subtype)) return 0 - Math.round(t.amount * 100);
    if (CASH_OUT.has(t.subtype)) return 0 - Math.round(t.amount * 100);
    return null;
  }
  if (t.type === "transfer" && t.subtype === "transfer" && t.quantity) {
    return Math.sign(t.quantity) * Math.abs(Math.round(t.amount * 100));
  }
  return null;
};

const mapFlow = (t: PlaidInvestmentTransaction): StoredFlow | null => {
  const amountCents = flowCents(t);
  return amountCents === null
    ? null
    : {
        plaidId: `plaid:${t.investment_transaction_id}`,
        accountId: `plaid:${t.account_id}`,
        date: t.date,
        amountCents,
      };
};

const flowWrites = (db: D1Database, flows: StoredFlow[]) =>
  flows.map((f) =>
    db
      .prepare(
        `INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES (?, ?, ?, ?)
         ON CONFLICT(plaid_id) DO UPDATE SET account_id = excluded.account_id,
           date = excluded.date, amount_cents = excluded.amount_cents`,
      )
      .bind(f.plaidId, f.accountId, f.date, f.amountCents),
  );

// A bank may return less than asked for, so known deposits start at its earliest row of any kind.
// After more than a week without a good read they start anew, unless the answer reaches back to it.
const depositReadWrites = (
  db: D1Database,
  accountIds: string[],
  earliest: ReadonlyMap<string, IsoDate>,
  today: IsoDate,
) => {
  const [answerStart = null] = [...earliest.values()].sort();
  return accountIds.map((id) =>
    db
      .prepare(
        `INSERT INTO plaid_account_listings
           (account_id, listed_on, deposits_known_since, deposits_checked_on)
         SELECT ?1, ?2, ?3, ?2 WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?1)
         ON CONFLICT(account_id) DO UPDATE SET deposits_known_since =
           CASE WHEN deposits_checked_on >= ?5 OR ?4 <= deposits_checked_on
             THEN min(COALESCE(deposits_known_since, excluded.deposits_known_since),
               COALESCE(excluded.deposits_known_since, deposits_known_since))
             ELSE excluded.deposits_known_since END,
           deposits_checked_on = excluded.deposits_checked_on`,
      )
      .bind(id, today, earliest.get(id) ?? null, answerStart, addDays(today, -GOOD_READ_DAYS)),
  );
};

export const investmentFlows = async (
  db: D1Database,
  from: IsoDate,
  to: IsoDate,
): Promise<InvestmentFlow[]> => {
  const { results } = await db
    .prepare(
      `SELECT account_id, date, amount_cents FROM investment_flows
       WHERE date >= ? AND date <= ? ORDER BY date, plaid_id`,
    )
    .bind(from, to)
    .all<{ account_id: string; date: string; amount_cents: number }>();
  return results.map((r) => ({
    accountId: r.account_id,
    date: r.date,
    amountCents: r.amount_cents,
  }));
};

// An account read in the last week is asked from a month before. Any other is asked the whole way.
const startDate = async (db: D1Database, accountIds: string[], today: IsoDate) => {
  const { results } = await db
    .prepare(
      `SELECT l.deposits_checked_on AS checked
       FROM json_each(?) a LEFT JOIN plaid_account_listings l ON l.account_id = a.value`,
    )
    .bind(JSON.stringify(accountIds))
    .all<{ checked: IsoDate | null }>();
  const recent = addDays(today, -GOOD_READ_DAYS);
  const [earliest] = results
    .map((r) =>
      r.checked && r.checked >= recent
        ? addDays(r.checked, -OVERLAP_DAYS)
        : addDays(today, -WINDOW_DAYS),
    )
    .sort();
  return earliest as IsoDate;
};

export const syncFlows = async (
  api: PlaidApi,
  db: D1Database,
  accessToken: string,
  accountIds: string[],
  today: IsoDate,
): Promise<number> => {
  const ids = accountIds.map((id) => `plaid:${id}`);
  const start = await startDate(db, ids, today);
  const flows: StoredFlow[] = [];
  const earliest = new Map<string, IsoDate>();
  let offset = 0;
  for (let total = 1; offset < total; ) {
    const page = await api<{
      investment_transactions: PlaidInvestmentTransaction[];
      total_investment_transactions: number;
    }>("/investments/transactions/get", {
      access_token: accessToken,
      start_date: start,
      end_date: today,
      options: { account_ids: accountIds, count: PAGE_SIZE, offset },
    });
    for (const t of page.investment_transactions) {
      const id = `plaid:${t.account_id}`;
      const first = earliest.get(id);
      if (!first || t.date < first) earliest.set(id, t.date);
    }
    flows.push(...page.investment_transactions.flatMap((t) => mapFlow(t) ?? []));
    total = page.total_investment_transactions;
    offset += page.investment_transactions.length;
    if (page.investment_transactions.length === 0 && offset < total)
      throw new Error("the bank's answer stopped short");
  }
  await db.batch([...flowWrites(db, flows), ...depositReadWrites(db, ids, earliest, today)]);
  return flows.length;
};
