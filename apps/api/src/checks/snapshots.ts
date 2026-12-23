import { BANK_ID_PREFIX, type DatedBalance } from "@finances/core";

const sum = (amount: string, from: string) => `COALESCE((SELECT SUM(${amount}) FROM ${from}), 0)`;

const held = (pending: number) =>
  sum(
    "x.amount_cents",
    `transactions x WHERE x.account_id = a.id AND instr(x.id, ?3) = 1 AND x.pending = ${pending}`,
  );

const removed = (pending: number) =>
  sum(
    "COALESCE(x.amount_cents, CAST(ROUND(-100 * json_extract(w.json, '$.amount')) AS INTEGER))",
    `removed_bank_rows x
     LEFT JOIN plaid_raw_transactions w ON w.transaction_id = x.transaction_id
     WHERE x.account_id = a.id AND instr(x.transaction_id, ?3) = 1
       AND COALESCE(json_extract(w.json, '$.pending'), 0) = ${pending}
       AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id = x.transaction_id)`,
  );

export const recordCheckSnapshots = (db: D1Database, balances: DatedBalance[]) =>
  db
    .prepare(
      `INSERT INTO check_snapshots (account_id, date, balance_cents, posted_cents, pending_cents)
       SELECT a.id, ?1, a.balance_cents,
         ${held(0)} + ${removed(0)},
         ${held(1)} + ${removed(1)}
       FROM accounts a
       WHERE a.id IN (SELECT value FROM json_each(?2)) AND a.type <> 'investment'
         AND (a.source = 'plaid' OR EXISTS
           (SELECT 1 FROM plaid_account_links l WHERE l.monarch_account_id = a.id))
       ON CONFLICT(account_id, date) DO UPDATE SET balance_cents = excluded.balance_cents,
         posted_cents = excluded.posted_cents, pending_cents = excluded.pending_cents`,
    )
    .bind(balances[0]?.date, JSON.stringify(balances.map((b) => b.accountId)), BANK_ID_PREFIX)
    .run();
