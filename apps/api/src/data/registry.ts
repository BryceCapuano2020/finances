export interface UserTable {
  name: string;
  class: "user";
  columns: string[];
  withheld: string[];
  redact: Record<string, string>;
}

type TableEntry = UserTable | { name: string; class: "secret" | "operator"; kept?: true };

const words = (text: string) => text.split(" ").filter(Boolean);

const user = (
  name: string,
  columns: string,
  withheld = "",
  redact: Record<string, string> = {},
): UserTable => ({
  name,
  class: "user",
  columns: words(columns),
  withheld: words(withheld),
  redact,
});

const unexported = (kind: "secret" | "operator", names: string): TableEntry[] =>
  words(names).map((name) => ({ name, class: kind }));

const survivesDelete = (names: string): TableEntry[] =>
  unexported("operator", names).map((t) => ({ ...t, kept: true }));

const withoutActorIds = "json_remove(actor_json, '$.clientId', '$.connectionId')";

const withoutItemSecrets = (column: string) =>
  `CASE WHEN tbl = 'plaid_items' THEN json_remove(${column}, '$.cursor', '$.error', '$.link_error') ELSE ${column} END`;

export const REGISTRY: TableEntry[] = [
  user("account_balances", "account_id date balance_cents"),
  user(
    "accounts",
    "id source external_id name institution type subtype balance_cents updated_at closed_on available_cents credit_limit_cents persistent_account_id mask official_name user_name hidden bank_last_reported_on balance_missing part_of part_cents part_on",
  ),
  user("agent_runs", "name started_at", "id connection_id run_id"),
  user("budget_lines", "month category_id planned_cents rollover_cents source"),
  user(
    "budget_settings",
    "id savings_target_cents capped_category_ids_json sinking_funds_json buffer_target_cents off_category_ids_json",
  ),
  user("categories", "id name grp kind variability rollover emoji disabled kind_from_user"),
  user("category_default_names", "category_id name"),
  user("category_merges", "from_id into_id"),
  user(
    "change_batches",
    "seq id at actor_json counts_json undoes undone_by tool summary",
    "connection_id session_id run_owner",
    { actor_json: withoutActorIds },
  ),
  user(
    "change_rows",
    "batch_id tbl key_json before_json after_json label label_date amount_cents",
    "",
    {
      before_json: withoutItemSecrets("before_json"),
      after_json: withoutItemSecrets("after_json"),
    },
  ),
  user("plan_left_out", "batch_id month category_id"),
  user("plan_start", "id after_seq lines_json"),
  user("plan_undo_targets", "batch_id target_id"),
  user("plan_write_downs", "batch_id month source_month"),
  user(
    "goals",
    "id source name target_cents current_cents monthly_planned_cents account_ids_json target_month",
  ),
  user(
    "holdings",
    "account_id symbol quantity value_cents cost_basis_cents quantity_unknown value_unknown",
    "",
    {
      quantity: "CASE WHEN quantity_unknown THEN NULL ELSE quantity END",
      value_cents: "CASE WHEN value_unknown THEN NULL ELSE value_cents END",
    },
  ),
  user(
    "insights",
    "key kind severity title detail figures_json subject_ids_json first_seen_at dismissed_at",
  ),
  user("investment_flows", "plaid_id account_id date amount_cents"),
  user(
    "mcp_connections",
    "client_name scopes account_ids_json daily_row_cap created_at last_used_at revoked_at",
    "id client_id user_id",
  ),
  user("mcp_usage", "bucket rows calls", "connection_id"),
  user("merged_imports", "transaction_id account_id kept_id date"),
  user(
    "kept_pending_edits",
    "transaction_id account_id date amount_cents merchant description state_json",
  ),
  user("net_worth_history", "source date assets_cents liabilities_cents"),
  user("payback_links", "id charge_id payback_id confirmed dismissed"),
  user("plaid_account_links", "plaid_account_id item_id monarch_account_id confirmed_at"),
  user(
    "plaid_account_listings",
    "account_id listed_on deposits_known_since deposits_checked_on deposits_unclear_on deposits_pending_on holdings_read_on holdings_missed",
  ),
  user("plaid_held_accounts", "account_id item_id held_at matched_at dismissed_at", "session_id"),
  user("plaid_item_accounts", "account_id item_id"),
  user(
    "plaid_items",
    "item_id institution_name created_at updated_at products institution_id status consent_expires_at last_synced_at sync_requested_at history_ready new_accounts dated_by_purchase",
    "access_token_enc cursor error link_error",
  ),
  user("plaid_link_steps", "item_id seq command input_json done_at", "session_id", {
    input_json: "json_remove(input_json, '$.error')",
  }),
  user("plaid_raw_accounts", "account_id json updated_at"),
  user("plaid_raw_transactions", "transaction_id json updated_at"),
  user(
    "plaid_sync_runs",
    "id item_id started_at finished_at counts_json undone_at",
    "cursor_before cursor_after",
  ),
  user("preferences", "key value_json"),
  user("recurring_decisions", "stream_key decision decided_at"),
  user(
    "recurring_streams",
    "id source merchant cadence amount_cents account_id category_id last_date next_date",
  ),
  user("removed_bank_rows", "transaction_id account_id date amount_cents description"),
  user("rules", "id source criteria_json actions_json position"),
  user("saved_filters", "id name query_json"),
  user("schedule_carry", "id through keys_json entries_json"),
  user(
    "schedule_entries",
    "id kind name payees_json category_id account_id amount_cents amount_varies amount_from cadence_json anchor ends_on state strength updated_at dismissed_edits_json counts_from",
  ),
  user(
    "statement_imports",
    "id account_id start_date end_date opening_cents closing_cents created_at",
  ),
  user("sync_runs", "id source started_at finished_at ok counts_json", "error"),
  user("tags", "id name"),
  user("transaction_flags", "transaction_id reason"),
  user(
    "transaction_overrides",
    "transaction_id category_id notes reviewed updated_at category_override count_as_spending merchant date",
  ),
  user("transaction_splits", "transaction_id lines_json"),
  user("transaction_tags", "transaction_id tag_id"),
  user(
    "transactions",
    "id account_id date amount_cents merchant raw_description category_id notes pending reviewed provider_category logo_url counterparty category_confidence authorized_date authorized_datetime datetime location_json payment_channel merchant_entity_id website counterparty_type counterparty_logo_url counterparty_website category_primary original_description",
  ),
  user("transfer_pairs", "id out_id in_id confirmed dismissed"),
  user("view_settings", "id spending_chart compare_to"),
  ...unexported("secret", "mcp_auth_requests mcp_idempotency mcp_previews oauth_tokens"),
  ...unexported(
    "operator",
    "check_alerts check_snapshots institution_logos plaid_webhook_seen sqlite_sequence write_guards",
  ),
  ...survivesDelete("plaid_locks prices"),
];

export const userTables = () => REGISTRY.filter((t): t is UserTable => t.class === "user");

const DELETED_AFTER_THEIR_ROWS = [
  ["transactions", "tags"],
  ["accounts", "categories"],
];

export const eraseTiers = (): string[][] => {
  const last = DELETED_AFTER_THEIR_ROWS.flat();
  const first = REGISTRY.filter((t) => !("kept" in t) && !last.includes(t.name)).map((t) => t.name);
  return [first, ...DELETED_AFTER_THEIR_ROWS];
};
