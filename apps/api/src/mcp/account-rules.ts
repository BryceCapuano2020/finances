// How a change row finds the account it belongs to, one rule per tracked table.
// A row whose account cannot be found is hidden from a limited connection.
type AccountRule =
  | "none" // the row belongs to no account
  | "id" // the row id (after the prefix) is a transaction id
  | "key" // the first key in the row id is an account id
  | "column" // the whole row has an account_id column
  | "raw-json" // the whole row holds the bank JSON, which has account_id
  | "links" // the row links two or more transactions
  | "entry"; // a schedule entry: its account then and now. One with no account is open to all

interface Entry {
  entity: string;
  prefix: string;
  rule: AccountRule;
}

const e = (entity: string, prefix: string, rule: AccountRule): Entry => ({ entity, prefix, rule });

// Keyed by entity and row id prefix, as `TRACKED` in db/changes/tracked.ts builds them.
const ACCOUNT_RULES: Entry[] = [
  e("account", "", "key"), // accounts
  e("account", "balance:", "key"),
  e("account", "statement:", "column"),
  e("account", "holding:", "key"),
  e("account", "flow:", "column"),
  e("account", "plaid_link:", "key"),
  e("category", "", "none"), // categories, category_merges
  e("setting", "tag:", "none"),
  e("goal", "", "none"),
  e("rule", "", "none"),
  e("transaction", "", "id"), // transactions, overrides, tags, flags, splits
  e("transaction", "removed:", "id"),
  e("transaction", "removed:merged:", "id"),
  e("budget_line", "", "none"),
  e("transfer_link", "transfer_pair:", "links"),
  e("payback_link", "payback_link:", "links"),
  e("connection", "plaid_item:", "none"),
  e("connection", "plaid_item_account:", "key"),
  e("connection", "plaid_raw_account:", "key"),
  e("connection", "plaid_raw_transaction:", "raw-json"),
  e("setting", "saved_filter:", "none"),
  e("setting", "budget_settings:", "none"),
  e("setting", "view_settings:", "none"),
  e("setting", "preference:", "none"),
  e("setting", "recurring:", "none"),
  e("setting", "recurring_stream:", "column"),
  e("setting", "insight:", "none"),
  e("setting", "schedule:", "entry"),
];

export const ruleOf = (entity: string, entityId: string): Entry | undefined =>
  ACCOUNT_RULES.filter((r) => r.entity === entity && entityId.startsWith(r.prefix)).sort(
    (a, b) => b.prefix.length - a.prefix.length,
  )[0];
