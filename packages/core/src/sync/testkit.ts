import type { ChangeRecord } from "../changes/types.ts";
import type { Command, Op, RowRef } from "../commands/types.ts";
import type { BankRow } from "./types.ts";

type Table = Map<string, ChangeRecord>;

const KEYS: Record<string, string[]> = {
  accounts: ["id"],
  account_balances: ["account_id", "date"],
  rules: ["id"],
  saved_filters: ["id"],
  transactions: ["id"],
  transaction_overrides: ["transaction_id"],
  transaction_tags: ["transaction_id"],
  transaction_flags: ["transaction_id"],
  transfer_pairs: ["id"],
  payback_links: ["id"],
  plaid_account_links: ["plaid_account_id"],
  removed_bank_rows: ["transaction_id"],
  merged_imports: ["transaction_id"],
  kept_pending_edits: ["transaction_id"],
  recurring_decisions: ["stream_key"],
  recurring_streams: ["id"],
  transaction_splits: ["transaction_id"],
  categories: ["id"],
  category_merges: ["from_id"],
  schedule_entries: ["id"],
};

const keyOf = (table: string, record: ChangeRecord) =>
  JSON.stringify((KEYS[table] ?? []).map((k) => record[k]));

export const memoryStore = (seed: Record<string, ChangeRecord[]> = {}) => {
  const tables = new Map<string, Table>();
  const table = (name: string) => {
    if (!KEYS[name]) throw new Error(`no table ${name}`);
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name) as Table;
  };
  for (const [name, rows] of Object.entries(seed))
    for (const row of rows) table(name).set(keyOf(name, row), row);
  const read = (ref: RowRef): ChangeRecord | null => {
    const found = table(ref.table).get(keyOf(ref.table, ref.key)) ?? null;
    if (ref.table !== "transaction_tags") return found;
    return { tag_ids: [...((found?.tag_ids as string[] | undefined) ?? [])].sort() };
  };
  const apply = (op: Op) => {
    const t = table(op.table);
    const key = keyOf(op.table, op.key);
    if (op.kind === "delete") t.delete(key);
    else if (op.kind === "update") {
      const current = t.get(key);
      if (current) t.set(key, { ...current, ...op.values });
    } else t.set(key, { ...t.get(key), ...op.key, ...op.values });
  };
  return {
    rows: (name: string) => [...table(name).values()],
    get: (name: string, key: ChangeRecord) => read({ table: name, key }),
    plan<Input>(command: Command<Input>, raw: unknown, now = "2030-04-01T00:00:00Z") {
      const parsed = command.parse(raw);
      if (!parsed.ok) throw new Error(parsed.error);
      const planned = command.plan(command.reads(parsed.value).map(read), parsed.value, now);
      if (!planned.ok) throw new Error(planned.message);
      return planned.plan.ops;
    },
    run<Input>(command: Command<Input>, raw: unknown, now?: string) {
      const ops = this.plan(command, raw, now);
      for (const op of ops) apply(op);
      return ops;
    },
  };
};

export const bankRow = (over: Partial<BankRow> & { id: string }): BankRow => ({
  account_id: "plaid:acct",
  date: "2030-03-02",
  amount_cents: -1_250,
  pending: false,
  merchant: "Corner Market",
  raw_description: "CORNER MARKET 12",
  provider_category: "FOOD_AND_DRINK",
  category_confidence: "high",
  logo_url: null,
  counterparty: null,
  pending_transaction_id: null,
  ...over,
});

export const ledgerRow = (over: ChangeRecord & { id: string }): ChangeRecord => ({
  account_id: "plaid:acct",
  date: "2030-03-02",
  amount_cents: -1_250,
  merchant: "Corner Market",
  raw_description: "CORNER MARKET 12",
  category_id: null,
  notes: "",
  pending: 0,
  reviewed: 0,
  provider_category: null,
  category_confidence: null,
  logo_url: null,
  counterparty: null,
  ...over,
});
