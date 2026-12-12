import { addDays, type InvestmentFlow, type IsoDate } from "@finances/core";
import type { PlaidApi } from "./client.ts";

const PAGE_SIZE = 500;
const WINDOW_DAYS = 730;
const OVERLAP_DAYS = 30;

export interface PlaidInvestmentTransaction {
  investment_transaction_id: string;
  account_id: string;
  date: string;
  amount: number | null;
  quantity: number | null;
  type: string | null;
  subtype: string | null;
}

export interface StoredFlow extends InvestmentFlow {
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

export const mapFlow = (t: PlaidInvestmentTransaction): StoredFlow | null => {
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

export const saveFlows = async (db: D1Database, flows: StoredFlow[]) => {
  if (flows.length === 0) return;
  await db.batch(
    flows.map((f) =>
      db
        .prepare(
          `INSERT INTO investment_flows (plaid_id, account_id, date, amount_cents) VALUES (?, ?, ?, ?)
           ON CONFLICT(plaid_id) DO UPDATE SET account_id = excluded.account_id,
             date = excluded.date, amount_cents = excluded.amount_cents`,
        )
        .bind(f.plaidId, f.accountId, f.date, f.amountCents),
    ),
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

const startDate = async (db: D1Database, accountIds: string[], today: IsoDate) => {
  const latest = await db
    .prepare(
      `SELECT MAX(date) AS date FROM investment_flows
       WHERE account_id IN (${accountIds.map(() => "?").join(",")})`,
    )
    .bind(...accountIds.map((id) => `plaid:${id}`))
    .first<{ date: string | null }>();
  return latest?.date ? addDays(latest.date, -OVERLAP_DAYS) : addDays(today, -WINDOW_DAYS);
};

export const syncFlows = async (
  api: PlaidApi,
  db: D1Database,
  accessToken: string,
  accountIds: string[],
  today: IsoDate,
): Promise<number> => {
  const start = await startDate(db, accountIds, today);
  let saved = 0;
  for (let offset = 0, total = 1; offset < total; ) {
    const page = await api<{
      investment_transactions: PlaidInvestmentTransaction[];
      total_investment_transactions: number;
    }>("/investments/transactions/get", {
      access_token: accessToken,
      start_date: start,
      end_date: today,
      options: { account_ids: accountIds, count: PAGE_SIZE, offset },
    });
    const flows = page.investment_transactions.flatMap((t) => mapFlow(t) ?? []);
    await saveFlows(db, flows);
    saved += flows.length;
    total = page.total_investment_transactions;
    offset += page.investment_transactions.length;
    if (page.investment_transactions.length === 0) break;
  }
  return saved;
};
