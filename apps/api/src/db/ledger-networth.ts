import type { DatedBalance, IsoDate } from "@finances/core";

interface BalanceRow {
  account_id: string;
  date: IsoDate;
  balance_cents: number;
}

export const toDatedBalance = (r: BalanceRow): DatedBalance => ({
  accountId: r.account_id,
  date: r.date,
  balanceCents: r.balance_cents,
});

export const balancesSql = `
  SELECT account_id, date, balance_cents FROM account_balances
  WHERE date <= ? ORDER BY date, account_id`;

export const backfillTransactionsSql = (transactionSelect: string) => `${transactionSelect}
  JOIN accounts a ON a.id = t.account_id AND a.type IN ('cash', 'credit')
  JOIN (SELECT account_id, MIN(date) AS first_date FROM account_balances GROUP BY account_id) f
    ON f.account_id = t.account_id
  WHERE t.pending = 0 AND t.date >= ? AND t.date <= f.first_date
  ORDER BY t.date, t.id`;
