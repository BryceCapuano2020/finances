import { type IsoDate, type OwnTransfer, onePairPerRow } from "@finances/core";

export const balancesSql = `
  SELECT account_id, date, balance_cents, 0 AS opening FROM account_balances
  WHERE account_id NOT IN (SELECT id FROM accounts WHERE opened_on IS NOT NULL)
  UNION ALL
  SELECT id, opened_on, balance_cents, 1 FROM accounts WHERE opened_on IS NOT NULL`;

const OWN_TRANSFER_ACCOUNTS = `
  SELECT x.account_id FROM transfer_pairs p
  JOIN transactions x ON x.id IN (p.out_id, p.in_id)
  WHERE p.dismissed = 0`;

export const netWorthTransactionsSql = (transactionSelect: string) => `${transactionSelect}
  LEFT JOIN accounts a ON a.id = t.account_id AND a.type IN ('cash', 'credit')
  LEFT JOIN (SELECT account_id, MIN(date) AS first_date FROM account_balances GROUP BY account_id) f
    ON f.account_id = a.id
  WHERE t.pending = 0 AND t.date >= ?
    AND (t.date <= f.first_date OR t.account_id IN (${OWN_TRANSFER_ACCOUNTS}))
  ORDER BY t.date, t.id`;

export interface OwnTransferRow {
  out_id: string;
  in_id: string;
  out_account: string;
  out_date: IsoDate;
  out_cents: number;
  in_account: string;
  in_date: IsoDate;
  in_cents: number;
}

export const toOwnTransfers = (rows: OwnTransferRow[]): OwnTransfer[] =>
  onePairPerRow(rows.map((r) => ({ ...r, outId: r.out_id, inId: r.in_id }))).map((r) => ({
    out: { accountId: r.out_account, date: r.out_date, cents: r.out_cents },
    into: { accountId: r.in_account, date: r.in_date, cents: r.in_cents },
  }));

export const ownTransfersSql = `
  SELECT p.out_id, p.in_id,
    o.account_id AS out_account, o.date AS out_date, o.amount_cents AS out_cents,
    i.account_id AS in_account, i.date AS in_date, i.amount_cents AS in_cents
  FROM transfer_pairs p
  JOIN transactions o ON o.id = p.out_id
  JOIN transactions i ON i.id = p.in_id
  WHERE p.dismissed = 0
  ORDER BY p.confirmed DESC, p.rowid DESC`;
