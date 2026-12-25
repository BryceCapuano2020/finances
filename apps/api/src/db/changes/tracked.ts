import { type ChangeEntity, PREFERENCES } from "@finances/core";

type Sql = (keys: string[]) => string;

export interface Tracked {
  table: string;
  entity: ChangeEntity;
  keys: string[];
  columns: string[];
  prefix?: string;
  partial?: boolean;
  tagSet?: boolean;
  fill?: Record<string, string>;
  label?: Sql;
  date?: Sql;
  amount?: Sql;
}

const transactionLabel: Sql = ([id]) => `(SELECT merchant FROM transactions WHERE id = ${id})`;
const transactionDate: Sql = ([id]) => `(SELECT date FROM transactions WHERE id = ${id})`;
const transactionAmount: Sql = ([id]) => `(SELECT amount_cents FROM transactions WHERE id = ${id})`;
const nameOf =
  (table: string, column = "name"): Sql =>
  ([id]) =>
    `(SELECT ${column} FROM ${table} WHERE id = ${id})`;

const accountName: Sql = ([id]) =>
  `(SELECT COALESCE(user_name, name) FROM accounts WHERE id = ${id})`;

const paybackLabel: Sql = ([id]) =>
  `(SELECT c.merchant || ' ← ' || p.merchant FROM payback_links l
    JOIN transactions c ON c.id = l.charge_id JOIN transactions p ON p.id = l.payback_id WHERE l.id = ${id})`;
const paybackOf =
  (column: string): Sql =>
  ([id]) =>
    `(SELECT p.${column} FROM payback_links l JOIN transactions p ON p.id = l.payback_id WHERE l.id = ${id})`;

const transferLabel: Sql = ([id]) =>
  `(SELECT COALESCE(ao.user_name, ao.name) || ' → ' || COALESCE(ai.user_name, ai.name) FROM transfer_pairs l
    JOIN transactions o ON o.id = l.out_id JOIN accounts ao ON ao.id = o.account_id
    JOIN transactions i ON i.id = l.in_id JOIN accounts ai ON ai.id = i.account_id WHERE l.id = ${id})`;
const transferOf =
  (column: string): Sql =>
  ([id]) =>
    `(SELECT o.${column} FROM transfer_pairs l JOIN transactions o ON o.id = l.out_id WHERE l.id = ${id})`;

const preferenceLabel: Sql = ([key]) =>
  `CASE ${key} ${Object.entries(PREFERENCES)
    .map(([k, spec]) => `WHEN '${k}' THEN '${spec.label}'`)
    .join(" ")} END`;

export const TRACKED: Tracked[] = [
  {
    table: "accounts",
    entity: "account",
    keys: ["id"],
    columns: [
      "id",
      "user_name",
      "hidden",
      "closed_on",
      "bank_last_reported_on",
      "source",
      "external_id",
      "name",
      "official_name",
      "institution",
      "type",
      "subtype",
      "mask",
      "balance_cents",
      "balance_missing",
      "available_cents",
      "credit_limit_cents",
      "persistent_account_id",
      "part_of",
      "part_cents",
      "part_on",
      "opened_on",
    ],
    fill: { updated_at: "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" },
    label: nameOf("accounts", "COALESCE(user_name, name)"),
  },
  {
    table: "account_balances",
    entity: "account",
    prefix: "balance:",
    keys: ["account_id", "date"],
    columns: ["account_id", "date", "balance_cents"],
    label: accountName,
    date: ([, date]) => date as string,
    amount: ([account, date]) =>
      `(SELECT balance_cents FROM account_balances WHERE account_id = ${account} AND date = ${date})`,
  },
  {
    table: "statement_imports",
    entity: "account",
    prefix: "statement:",
    keys: ["id"],
    columns: [
      "id",
      "account_id",
      "start_date",
      "end_date",
      "opening_cents",
      "closing_cents",
      "created_at",
    ],
    label: ([id]) =>
      `(SELECT COALESCE(a.user_name, a.name) FROM statement_imports s JOIN accounts a ON a.id = s.account_id WHERE s.id = ${id})`,
    date: ([id]) => `(SELECT end_date FROM statement_imports WHERE id = ${id})`,
    amount: ([id]) => `(SELECT closing_cents FROM statement_imports WHERE id = ${id})`,
  },
  {
    table: "holdings",
    entity: "account",
    prefix: "holding:",
    keys: ["account_id", "symbol"],
    columns: [
      "account_id",
      "symbol",
      "quantity",
      "value_cents",
      "cost_basis_cents",
      "quantity_unknown",
      "value_unknown",
      "security_id",
    ],
    label: ([account]) =>
      `(SELECT COALESCE(a.user_name, a.name) FROM accounts a WHERE a.id = ${account})`,
  },
  {
    table: "investment_flows",
    entity: "account",
    prefix: "flow:",
    keys: ["plaid_id"],
    columns: ["plaid_id", "account_id", "date", "amount_cents"],
    label: ([id]) =>
      `(SELECT COALESCE(a.user_name, a.name) FROM investment_flows f JOIN accounts a ON a.id = f.account_id WHERE f.plaid_id = ${id})`,
    date: ([id]) => `(SELECT date FROM investment_flows WHERE plaid_id = ${id})`,
    amount: ([id]) => `(SELECT amount_cents FROM investment_flows WHERE plaid_id = ${id})`,
  },
  {
    table: "categories",
    entity: "category",
    keys: ["id"],
    columns: [
      "id",
      "name",
      "grp",
      "kind",
      "variability",
      "rollover",
      "emoji",
      "disabled",
      "kind_from_user",
    ],
    label: nameOf("categories"),
  },
  {
    table: "tags",
    entity: "setting",
    prefix: "tag:",
    keys: ["id"],
    columns: ["id", "name"],
    label: nameOf("tags"),
  },
  {
    table: "goals",
    entity: "goal",
    keys: ["id"],
    columns: [
      "id",
      "source",
      "name",
      "target_cents",
      "current_cents",
      "monthly_planned_cents",
      "account_ids_json",
      "target_month",
    ],
    label: nameOf("goals"),
  },
  {
    table: "rules",
    entity: "rule",
    keys: ["id"],
    columns: ["id", "source", "criteria_json", "actions_json", "position"],
    label: ([id]) =>
      `(SELECT COALESCE(json_extract(criteria_json, '$.merchant.value'), json_extract(criteria_json, '$.statementContains')) FROM rules WHERE id = ${id})`,
  },
  {
    table: "transactions",
    entity: "transaction",
    keys: ["id"],
    columns: [
      "id",
      "account_id",
      "date",
      "amount_cents",
      "merchant",
      "raw_description",
      "category_id",
      "notes",
      "pending",
      "reviewed",
      "provider_category",
      "logo_url",
      "counterparty",
      "category_confidence",
      "authorized_date",
      "authorized_datetime",
      "datetime",
      "location_json",
      "payment_channel",
      "merchant_entity_id",
      "website",
      "counterparty_type",
      "counterparty_logo_url",
      "counterparty_website",
      "category_primary",
      "original_description",
      "bank_merchant",
    ],
    label: transactionLabel,
    date: transactionDate,
    amount: transactionAmount,
  },
  {
    table: "transaction_overrides",
    entity: "transaction",
    keys: ["transaction_id"],
    columns: [
      "transaction_id",
      "category_id",
      "category_override",
      "notes",
      "reviewed",
      "count_as_spending",
      "merchant",
      "date",
    ],
    partial: true,
    fill: { updated_at: "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" },
    label: transactionLabel,
    date: transactionDate,
    amount: transactionAmount,
  },
  {
    table: "transaction_tags",
    entity: "transaction",
    keys: ["transaction_id"],
    columns: ["tag_ids"],
    tagSet: true,
    label: transactionLabel,
    date: transactionDate,
    amount: transactionAmount,
  },
  {
    table: "budget_lines",
    entity: "budget_line",
    keys: ["month", "category_id"],
    columns: ["month", "category_id", "planned_cents", "rollover_cents", "source"],
    label: ([, category]) => `(SELECT name FROM categories WHERE id = ${category})`,
    date: ([month]) => month as string,
  },
  {
    table: "category_merges",
    entity: "category",
    keys: ["from_id"],
    columns: ["from_id", "into_id"],
    partial: true,
  },
  {
    table: "transaction_flags",
    entity: "transaction",
    keys: ["transaction_id"],
    columns: ["transaction_id", "reason"],
    label: transactionLabel,
    date: transactionDate,
    amount: transactionAmount,
  },
  {
    table: "transaction_splits",
    entity: "transaction",
    keys: ["transaction_id"],
    columns: ["transaction_id", "lines_json"],
    label: transactionLabel,
    date: transactionDate,
    amount: transactionAmount,
  },
  {
    table: "merged_imports",
    entity: "transaction",
    prefix: "removed:merged:",
    keys: ["transaction_id"],
    columns: ["transaction_id", "account_id", "kept_id", "date"],
    label: () => "'Imported row merged'",
  },
  {
    table: "removed_bank_rows",
    entity: "transaction",
    prefix: "removed:",
    keys: ["transaction_id"],
    columns: ["transaction_id", "account_id", "date", "amount_cents", "description"],
    label: ([id]) =>
      `CASE WHEN ${id} LIKE 'plaid:%' THEN 'Bank row removed' ELSE 'Imported row removed' END`,
  },
  {
    table: "kept_pending_edits",
    entity: "transaction",
    prefix: "kept:",
    keys: ["transaction_id"],
    columns: [
      "transaction_id",
      "account_id",
      "date",
      "amount_cents",
      "merchant",
      "description",
      "state_json",
    ],
    label: () => "'Removed pending charge'",
  },
  {
    table: "transfer_pairs",
    entity: "transfer_link",
    prefix: "transfer_pair:",
    keys: ["id"],
    columns: ["id", "out_id", "in_id", "confirmed", "dismissed"],
    label: transferLabel,
    date: transferOf("date"),
    amount: transferOf("amount_cents"),
  },
  {
    table: "payback_links",
    entity: "payback_link",
    prefix: "payback_link:",
    keys: ["id"],
    columns: ["id", "charge_id", "payback_id", "confirmed", "dismissed"],
    label: paybackLabel,
    date: paybackOf("date"),
    amount: paybackOf("amount_cents"),
  },
  {
    table: "plaid_account_links",
    entity: "account",
    prefix: "plaid_link:",
    keys: ["plaid_account_id"],
    columns: ["plaid_account_id", "item_id", "monarch_account_id", "confirmed_at"],
    label: ([id]) => `(SELECT COALESCE(a.user_name, a.name) FROM accounts a WHERE a.id = ${id})`,
  },
  {
    table: "plaid_items",
    entity: "connection",
    prefix: "plaid_item:",
    keys: ["item_id"],
    columns: ["item_id", "status", "cursor", "link_error"],
    label: ([id]) => `(SELECT institution_name FROM plaid_items WHERE item_id = ${id})`,
  },
  {
    table: "plaid_item_accounts",
    entity: "connection",
    prefix: "plaid_item_account:",
    keys: ["account_id"],
    columns: ["account_id", "item_id"],
  },
  {
    table: "plaid_raw_accounts",
    entity: "connection",
    prefix: "plaid_raw_account:",
    keys: ["account_id"],
    columns: ["account_id", "json", "updated_at"],
  },
  {
    table: "plaid_raw_transactions",
    entity: "connection",
    prefix: "plaid_raw_transaction:",
    keys: ["transaction_id"],
    columns: ["transaction_id", "json", "updated_at"],
  },
  {
    table: "saved_filters",
    entity: "setting",
    prefix: "saved_filter:",
    keys: ["id"],
    columns: ["id", "name", "query_json"],
    label: nameOf("saved_filters"),
  },
  {
    table: "budget_settings",
    entity: "setting",
    prefix: "budget_settings:",
    keys: ["id"],
    columns: [
      "id",
      "savings_target_cents",
      "capped_category_ids_json",
      "off_category_ids_json",
      "sinking_funds_json",
      "buffer_target_cents",
    ],
  },
  {
    table: "view_settings",
    entity: "setting",
    prefix: "view_settings:",
    keys: ["id"],
    columns: ["id", "spending_chart", "compare_to"],
  },
  {
    table: "preferences",
    entity: "setting",
    prefix: "preference:",
    keys: ["key"],
    columns: ["key", "value_json"],
    label: preferenceLabel,
  },
  {
    table: "recurring_decisions",
    entity: "setting",
    prefix: "recurring:",
    keys: ["stream_key"],
    columns: ["stream_key", "decision", "decided_at"],
  },
  {
    table: "recurring_streams",
    entity: "setting",
    prefix: "recurring_stream:",
    keys: ["id"],
    columns: [
      "id",
      "source",
      "merchant",
      "cadence",
      "amount_cents",
      "account_id",
      "category_id",
      "last_date",
      "next_date",
    ],
    label: nameOf("recurring_streams", "merchant"),
  },
  {
    table: "schedule_entries",
    entity: "setting",
    prefix: "schedule:",
    keys: ["id"],
    columns: [
      "id",
      "kind",
      "name",
      "payees_json",
      "category_id",
      "account_id",
      "amount_cents",
      "amount_varies",
      "amount_from",
      "cadence_json",
      "anchor",
      "counts_from",
      "ends_on",
      "state",
      "strength",
      "dismissed_edits_json",
    ],
    fill: { updated_at: "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" },
    label: nameOf("schedule_entries"),
  },
  {
    table: "insights",
    entity: "setting",
    prefix: "insight:",
    keys: ["key"],
    columns: ["key", "dismissed_at"],
    label: ([key]) => `(SELECT title FROM insights WHERE key = ${key})`,
  },
];

export const tracked = (table: string): Tracked => {
  const def = TRACKED.find((t) => t.table === table);
  if (!def) throw new Error(`untracked table ${table}`);
  return def;
};

export const isTracked = (table: string): boolean => TRACKED.some((t) => t.table === table);

export const rank = (table: string) => TRACKED.findIndex((t) => t.table === table);
