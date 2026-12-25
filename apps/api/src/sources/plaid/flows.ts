import { addDays, type InvestmentFlow, type IsoDate } from "@finances/core";
import type { PlaidApi } from "./client.ts";
import { boundaryOf } from "./flow-types.ts";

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

// Null moves no money in or out. "unknown" moves it in a way that cannot be told.
const flowCents = (t: PlaidInvestmentTransaction): number | "unknown" | null => {
  const boundary = boundaryOf(t.type, t.subtype);
  if (boundary === "inside" || (t.amount === 0 && !t.quantity)) return null;
  if (boundary === "unknown" || !t.amount) return "unknown";
  const cents = Math.round(t.amount * 100);
  if (boundary === "either")
    return t.quantity ? Math.sign(t.quantity) * Math.abs(cents) : 0 - cents;
  // A cash row is positive when cash leaves, a buy or sell when cash pays for what arrives.
  return t.type === "cash" ? 0 - cents : cents;
};

const mapFlow = (t: PlaidInvestmentTransaction, amountCents: number): StoredFlow => ({
  plaidId: `plaid:${t.investment_transaction_id}`,
  accountId: `plaid:${t.account_id}`,
  date: t.date,
  amountCents,
});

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

// No return is told over a row that cannot be. A balance of the row's own day may not show it yet,
// and a return starts from the balance of the day before the known deposits.
const unknownWrites = (db: D1Database, lastUnknown: ReadonlyMap<string, IsoDate>) =>
  [...lastUnknown].map(([id, date]) =>
    db
      .prepare(
        `UPDATE plaid_account_listings SET deposits_known_since = ?2
         WHERE account_id = ?1 AND deposits_known_since < ?2`,
      )
      .bind(id, addDays(date, 2)),
  );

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
  const lastUnknown = new Map<string, IsoDate>();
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
      const cents = flowCents(t);
      if (cents === "unknown") {
        const last = lastUnknown.get(id);
        if (!last || t.date > last) lastUnknown.set(id, t.date);
      } else if (cents !== null) flows.push(mapFlow(t, cents));
    }
    total = page.total_investment_transactions;
    offset += page.investment_transactions.length;
    if (page.investment_transactions.length === 0 && offset < total)
      throw new Error("the bank's answer stopped short");
  }
  await db.batch([
    ...flowWrites(db, flows),
    ...depositReadWrites(db, ids, earliest, today),
    ...unknownWrites(db, lastUnknown),
  ]);
  return flows.length;
};
