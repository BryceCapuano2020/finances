import { addDays, type InvestmentFlow, type IsoDate } from "@finances/core";
import { removeFlows, removeUnlisted } from "../../db/write/flow-removal.ts";
import type { PlaidApi } from "./client.ts";
import { type DatedFlow, listedTwice } from "./flow-twice.ts";
import { boundaryOf, ORDINARY_ACCOUNTS } from "./flow-types.ts";

const PAGE_SIZE = 500;
const WINDOW_DAYS = 730;
const OVERLAP_DAYS = 30;
const GOOD_READ_DAYS = 7;
const EDGE_DAYS = 7;

export interface PlaidInvestmentTransaction {
  investment_transaction_id: string;
  account_id: string;
  date: string;
  amount: number | null;
  quantity: number | null;
  type: string | null;
  subtype: string | null;
}

// Null moves no money in or out. "unknown" moves it in a way that cannot be told.
const flowCents = (t: PlaidInvestmentTransaction, ordinary: boolean): number | "unknown" | null => {
  const boundary = boundaryOf(t.type, t.subtype, ordinary);
  if (boundary === "inside" || (t.amount === 0 && !t.quantity)) return null;
  if (boundary === "unknown" || !t.amount) return "unknown";
  const cents = Math.round(t.amount * 100);
  // A cash row is positive when cash leaves. Elsewhere the shares say which way, and without them
  // a transfer reads as cash and a buy or sale by what paid for it.
  if (t.type === "cash") return 0 - cents;
  if (t.quantity) return Math.sign(t.quantity) * Math.abs(cents);
  return boundary === "either" ? 0 - cents : cents;
};

const sideOf = (type: string | null): DatedFlow["side"] =>
  type === "cash" ? "cash" : type === "transfer" ? "other" : "trade";

const mapFlow = (t: PlaidInvestmentTransaction, amountCents: number): DatedFlow => ({
  plaidId: `plaid:${t.investment_transaction_id}`,
  accountId: `plaid:${t.account_id}`,
  date: t.date,
  amountCents,
  side: sideOf(t.type),
});

const flowWrites = (db: D1Database, flows: DatedFlow[]) =>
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

// A return starts from the day before the known deposits, and a balance of the row's own day may not
// show it yet. So no return is told over a row that cannot be, until two days after it.
export const KNOWN_SINCE = `max(deposits_known_since,
  COALESCE(date(deposits_unclear_on, '+2 days'), ''),
  COALESCE(date(deposits_pending_on, '+2 days'), ''))`;

// An unclear day stays. A pending one is what the bank lists as pending now.
const unclearWrites = (
  db: D1Database,
  accountIds: string[],
  unclear: ReadonlyMap<string, IsoDate>,
  pending: ReadonlyMap<string, IsoDate>,
) =>
  accountIds.map((id) =>
    db
      .prepare(
        `UPDATE plaid_account_listings SET deposits_pending_on = ?2,
           deposits_unclear_on = NULLIF(max(COALESCE(deposits_unclear_on, ''), ?3), '')
         WHERE account_id = ?1`,
      )
      .bind(id, pending.get(id) ?? null, unclear.get(id) ?? ""),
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

// An account read in the last week is asked from a month before, or from a row still pending. Any
// other is asked the whole way.
const startDate = async (db: D1Database, accountIds: string[], today: IsoDate) => {
  const { results } = await db
    .prepare(
      `SELECT l.deposits_checked_on AS checked, l.deposits_pending_on AS pending
       FROM json_each(?) a LEFT JOIN plaid_account_listings l ON l.account_id = a.value`,
    )
    .bind(JSON.stringify(accountIds))
    .all<{ checked: IsoDate | null; pending: IsoDate | null }>();
  const recent = addDays(today, -GOOD_READ_DAYS);
  const [earliest] = results
    .map((r) => {
      if (!r.checked || r.checked < recent) return addDays(today, -WINDOW_DAYS);
      const month = addDays(r.checked, -OVERLAP_DAYS);
      return r.pending && r.pending < month ? r.pending : month;
    })
    .sort();
  return earliest as IsoDate;
};

const ordinaryAccounts = async (db: D1Database, accountIds: string[]) => {
  const { results } = await db
    .prepare(
      `SELECT id FROM accounts WHERE id IN (SELECT value FROM json_each(?1))
         AND subtype IN (SELECT value FROM json_each(?2))`,
    )
    .bind(JSON.stringify(accountIds), JSON.stringify(ORDINARY_ACCOUNTS))
    .all<{ id: string }>();
  return new Set(results.map((r) => r.id));
};

const later = (days: Map<string, IsoDate>, id: string, date: IsoDate) => {
  const last = days.get(id);
  if (!last || date > last) days.set(id, date);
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
  const ordinary = await ordinaryAccounts(db, ids);
  const found: DatedFlow[] = [];
  const earliest = new Map<string, IsoDate>();
  const unclear = new Map<string, IsoDate>();
  const pending = new Map<string, IsoDate>();
  let offset = 0;
  const seen = new Set<string>();
  const totals = new Set<number>();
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
      seen.add(t.investment_transaction_id);
      const id = `plaid:${t.account_id}`;
      const first = earliest.get(id);
      if (!first || t.date < first) earliest.set(id, t.date);
      const cents = flowCents(t, ordinary.has(id));
      if (cents === "unknown")
        later(t.subtype?.startsWith("pending ") ? pending : unclear, id, t.date);
      else if (cents !== null) found.push(mapFlow(t, cents));
    }
    total = page.total_investment_transactions;
    totals.add(total);
    offset += page.investment_transactions.length;
    if (page.investment_transactions.length === 0 && offset < total)
      throw new Error("the bank's answer stopped short");
  }
  const twice = listedTwice(found);
  // Near the first day asked, a buy or sale may repeat a cash row this answer cannot show, directly
  // or through a run of equal ones. Those days stay as decided when they were well inside an answer.
  const decided = start > addDays(today, -WINDOW_DAYS) ? addDays(start, EDGE_DAYS) : "";
  const flows = found.filter(
    (f) => !twice.has(f.plaidId) && !(f.side === "trade" && f.date < decided),
  );
  const listed = found.flatMap((f) => (twice.has(f.plaidId) ? [] : f.plaidId));
  await db.batch([
    removeFlows(db, twice),
    // A list that changed between pages can skip a row, which then only looks gone.
    ...(totals.size === 1 && seen.size === offset
      ? removeUnlisted(db, {
          accountIds: ids,
          plaidIds: listed,
          earliest,
          floor: decided,
          today,
        })
      : []),
    ...flowWrites(db, flows),
    ...depositReadWrites(db, ids, earliest, today),
    ...unclearWrites(db, ids, unclear, pending),
  ]);
  return flows.length;
};
