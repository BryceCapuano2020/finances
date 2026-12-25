import { addDays, type InvestmentFlow, type IsoDate } from "@finances/core";
import { removeFlows, settleUnlisted } from "../../db/write/flow-removal.ts";
import type { PlaidApi } from "./client.ts";
import { type DatedFlow, listedTwice } from "./flow-twice.ts";
import { boundaryOf, ORDINARY_ACCOUNTS } from "./flow-types.ts";

const PAGE_SIZE = 500;
const WINDOW_DAYS = 730;
const OVERLAP_DAYS = 30;
const GOOD_READ_DAYS = 7;
const EDGE_DAYS = 7;
const WHOLE_READ_DAYS = [1, 3, 7, 30];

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
         ON CONFLICT(plaid_id) DO UPDATE SET account_id = excluded.account_id, missed_on = NULL,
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
  whole: boolean,
) => {
  const [answerStart = null] = [...earliest.values()].sort();
  return accountIds.map((id) =>
    db
      .prepare(
        `INSERT INTO plaid_account_listings
           (account_id, listed_on, deposits_known_since, deposits_checked_on,
            deposits_first_checked_on, deposits_whole_read_on)
         SELECT ?1, ?2, ?3, ?2, ?2, ?6 WHERE EXISTS (SELECT 1 FROM accounts WHERE id = ?1)
         ON CONFLICT(account_id) DO UPDATE SET deposits_known_since =
           CASE WHEN deposits_checked_on >= ?5 OR ?4 <= deposits_checked_on
             THEN min(COALESCE(deposits_known_since, excluded.deposits_known_since),
               COALESCE(excluded.deposits_known_since, deposits_known_since))
             ELSE excluded.deposits_known_since END,
           deposits_first_checked_on = COALESCE(deposits_first_checked_on,
             CASE WHEN deposits_checked_on IS NULL THEN excluded.deposits_checked_on END),
           deposits_whole_read_on =
             COALESCE(excluded.deposits_whole_read_on, deposits_whole_read_on),
           deposits_checked_on = excluded.deposits_checked_on`,
      )
      .bind(
        id,
        today,
        earliest.get(id) ?? null,
        answerStart,
        addDays(today, -GOOD_READ_DAYS),
        whole ? today : null,
      ),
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

interface Listing {
  id: string;
  checked: IsoDate | null;
  pending: IsoDate | null;
  first: IsoDate | null;
  whole: IsoDate | null;
}

const wholeReadDue = ({ first, whole }: Listing, today: IsoDate) =>
  WHOLE_READ_DAYS.some((days) => {
    if (!first) return false;
    const day = addDays(first, days);
    return day <= today && (whole ?? first) < day;
  });

const readPlan = async (db: D1Database, accountIds: string[], today: IsoDate) => {
  const { results } = await db
    .prepare(
      `SELECT a.value AS id, l.deposits_checked_on AS checked, l.deposits_pending_on AS pending,
         l.deposits_first_checked_on AS first, l.deposits_whole_read_on AS whole
       FROM json_each(?) a LEFT JOIN plaid_account_listings l ON l.account_id = a.value`,
    )
    .bind(JSON.stringify(accountIds))
    .all<Listing>();
  const recent = addDays(today, -GOOD_READ_DAYS);
  const [start] = results
    .map((r) => {
      if (!r.checked || r.checked < recent) return addDays(today, -WINDOW_DAYS);
      const month = addDays(r.checked, -OVERLAP_DAYS);
      return r.pending && r.pending < month ? r.pending : month;
    })
    .sort();
  return {
    start: start as IsoDate,
    readBefore: new Set(results.flatMap((r) => (r.checked ? r.id : []))),
    wholeDue: results.some((r) => wholeReadDue(r, today)),
  };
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

interface Request {
  api: PlaidApi;
  accessToken: string;
  accountIds: string[];
  today: IsoDate;
  holdingsRead: boolean;
}

const readDays = async (
  { api, accessToken, accountIds, today, holdingsRead }: Request,
  start: IsoDate,
  ordinary: ReadonlySet<string>,
) => {
  const found: DatedFlow[] = [];
  const earliest = new Map<string, IsoDate>();
  const unclear = new Map<string, IsoDate>();
  const pending = new Map<string, IsoDate>();
  const seen = new Set<string>();
  const listed = new Set<string>();
  let pages = 0;
  let offset = 0;
  for (let total = 1; offset < total; ) {
    const page = await api<{
      investment_transactions: PlaidInvestmentTransaction[];
      total_investment_transactions: number;
      accounts?: { account_id: string }[];
    }>("/investments/transactions/get", {
      access_token: accessToken,
      start_date: start,
      end_date: today,
      options: { account_ids: accountIds, count: PAGE_SIZE, offset },
    });
    if (holdingsRead) for (const a of page.accounts ?? []) listed.add(`plaid:${a.account_id}`);
    for (const t of page.investment_transactions) {
      seen.add(`plaid:${t.investment_transaction_id}`);
      const id = `plaid:${t.account_id}`;
      const first = earliest.get(id);
      if (!first || t.date < first) earliest.set(id, t.date);
      const cents = flowCents(t, ordinary.has(id));
      if (cents === "unknown")
        later(t.subtype?.startsWith("pending ") ? pending : unclear, id, t.date);
      else if (cents !== null) found.push(mapFlow(t, cents));
    }
    total = page.total_investment_transactions;
    pages += 1;
    offset += page.investment_transactions.length;
    if (page.investment_transactions.length === 0 && offset < total)
      throw new Error("the bank's answer stopped short");
  }
  return { start, found, earliest, unclear, pending, seen, listed, pages };
};

interface Stored {
  ids: string[];
  readBefore: ReadonlySet<string>;
  today: IsoDate;
  at: string;
}

const storeRead = async (
  db: D1Database,
  {
    start,
    found,
    earliest,
    unclear,
    pending,
    seen,
    listed,
    pages,
  }: Awaited<ReturnType<typeof readDays>>,
  { ids, readBefore, today, at }: Stored,
): Promise<number> => {
  const twice = listedTwice(found);
  // Near the first day asked, a buy or sale may repeat a cash row this answer cannot show, directly
  // or through a run of equal ones. Those days stay as decided when they were well inside an answer.
  const floors = new Map(
    ids.map((id) => [id, readBefore.has(id) ? addDays(start, EDGE_DAYS) : ""]),
  );
  const flows = found.filter(
    (f) =>
      !twice.has(f.plaidId) && !(f.side === "trade" && f.date < (floors.get(f.accountId) ?? "")),
  );
  const { writes, skipped } = await settleUnlisted(db, {
    seen: [...seen],
    flows,
    earliest,
    floors,
    today,
    at,
    // A list read in pages can skip a row at a border, which then only looks gone.
    removes: pages === 1,
    quiet: {
      accounts: ids.filter((id) => listed.has(id)),
      since: addDays(today, EDGE_DAYS - OVERLAP_DAYS),
    },
  });
  const added = flows.filter((f) => !skipped.has(f.plaidId));
  await db.batch([
    removeFlows(db, twice),
    ...writes,
    ...flowWrites(db, added),
    ...depositReadWrites(db, ids, earliest, today, start === addDays(today, -WINDOW_DAYS)),
    ...unclearWrites(db, ids, unclear, pending),
  ]);
  return added.length;
};

export const syncFlows = async (
  api: PlaidApi,
  db: D1Database,
  accessToken: string,
  accountIds: string[],
  today: IsoDate,
  at = new Date().toISOString(),
  holdingsRead = false,
): Promise<number> => {
  const ids = accountIds.map((id) => `plaid:${id}`);
  const { start, readBefore, wholeDue } = await readPlan(db, ids, today);
  const ordinary = await ordinaryAccounts(db, ids);
  const request = { api, accessToken, accountIds, today, holdingsRead };
  const stored = { ids, readBefore, today, at };
  const count = await storeRead(db, await readDays(request, start, ordinary), stored);
  const window = addDays(today, -WINDOW_DAYS);
  if (!wholeDue || start === window) return count;
  return storeRead(db, await readDays(request, window, ordinary), stored);
};
