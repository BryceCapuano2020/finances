import {
  type Account,
  type DatedBalance,
  type HandDay,
  handBalances,
  withHandBalances,
} from "@finances/core";
import { balancesSql } from "./ledger-networth.ts";

const DAYS = `SELECT t.account_id AS accountId, COALESCE(o.date, t.date) AS date,
    SUM(t.amount_cents) AS cents
  FROM accounts a CROSS JOIN transactions t ON t.account_id = a.id
  LEFT JOIN transaction_overrides o ON o.transaction_id = t.id
  WHERE a.opened_on IS NOT NULL GROUP BY 1, 2`;

const handDays = async (db: D1Database) => (await db.prepare(DAYS).all<HandDay>()).results;

export const counted = async (db: D1Database, accounts: Promise<Account[]>) => {
  const read = await accounts;
  return read.some((a) => a.openedOn) ? withHandBalances(read, await handDays(db)) : read;
};

interface Row {
  account_id: string;
  date: string;
  balance_cents: number;
  opening: number;
}

export const datedBalances = async (db: D1Database): Promise<DatedBalance[]> => {
  const { results } = await db.prepare(balancesSql).all<Row>();
  const openings = results
    .filter((r) => r.opening)
    .map((r) => ({ accountId: r.account_id, date: r.date, cents: r.balance_cents }));
  const stored = results
    .filter((r) => !r.opening)
    .map((r) => ({ accountId: r.account_id, date: r.date, balanceCents: r.balance_cents }));
  const made = openings.length ? handBalances(openings, await handDays(db)) : [];
  return [...stored, ...made].sort(
    (a, b) => a.date.localeCompare(b.date) || a.accountId.localeCompare(b.accountId),
  );
};
