import { type AddTransaction, addTransaction, type ChangeRecord, refused } from "@finances/core";
import type { CommandOutcome, CommandRunner } from "./write/run.ts";

const FIRST_WRITE = `SELECT batch_id, tbl, after_json AS after FROM change_rows
  WHERE batch_id = (SELECT batch_id FROM change_rows
    WHERE tbl = 'transactions' AND key_json = json_array(?) AND before_json IS NULL
    ORDER BY rowid LIMIT 1)`;

interface Written {
  batch_id: string;
  tbl: string;
  after: string | null;
}

export const answered = (changeId: string): CommandOutcome => ({
  ok: true,
  plan: { ops: [], preview: [], count: 0, changeId },
});

const firstAdd = async (db: D1Database, asked: AddTransaction) => {
  const { results } = await db.prepare(FIRST_WRITE).bind(asked.id).all<Written>();
  const [head] = results;
  if (!head) return null;
  const written = (table: string) =>
    results.flatMap((r) =>
      r.tbl === table && r.after ? [JSON.parse(r.after) as ChangeRecord] : [],
    );
  const [row] = written("transactions");
  const [chosen] = written("transaction_overrides");
  const [account] = written("accounts");
  const tags = (written("transaction_tags")[0]?.tag_ids ?? []) as string[];
  const made = asked.new_account;
  const same =
    row?.date === asked.date &&
    row.amount_cents === asked.amount_cents &&
    row.raw_description === asked.merchant.trim() &&
    row.notes === (asked.notes ?? "") &&
    (chosen?.category_override ? chosen.category_id : null) === (asked.category_id ?? null) &&
    String([...tags].sort()) === String([...(asked.tag_ids ?? [])].sort()) &&
    (made
      ? account?.name === made.name &&
        account.type === (made.type ?? "cash") &&
        account.balance_cents === (made.balance_now_cents ?? 0) - asked.amount_cents
      : row.account_id === asked.account_id);
  return same
    ? answered(head.batch_id)
    : refused("invalid_input", "already added, change that row instead");
};

export const addingOnce = (commands: CommandRunner, db: D1Database): CommandRunner => ({
  async run(command, raw, options) {
    if (command.name !== addTransaction.name) return commands.run(command, raw, options);
    const asked = raw as AddTransaction;
    const first = await firstAdd(db, asked);
    if (first) return first;
    const outcome = await commands.run(command, raw, options);
    return outcome.ok ? outcome : ((await firstAdd(db, asked)) ?? outcome);
  },
});
