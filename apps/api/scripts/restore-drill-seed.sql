INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at, mask)
VALUES ('drill-a1', 'plaid', 'x1', 'Drill Checking', 'Drill Bank', 'cash', 'checking', 123456, '2026-01-02T00:00:00Z', '0000'),
       ('drill-a2', 'plaid', 'x2', 'Drill "Card"; O''Test', 'Drill Bank', 'credit', 'credit card', -4200, '2026-01-02T00:00:00Z', '0000'),
       ('drill-a3', 'demo', 'x3', 'Drill Empty 🧪', 'Drill Invest', 'investment', 'brokerage', 9007199254740991, '2026-01-02T00:00:00Z', NULL);
UPDATE accounts SET part_of = 'drill-a3', part_cents = 100, part_on = '2026-01-02' WHERE id = 'drill-a1';
INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
VALUES ('drill-c1', 'Drill Food', 'Drill', 'expense', NULL, 0, 'x', 0),
       ('drill-c2', 'Drill Fun', 'Drill', 'expense', 'flexible', 1, 'y', 0);
UPDATE categories SET name = 'Drill Play' WHERE id = 'drill-c2';
INSERT INTO category_merges VALUES ('drill-c9', 'drill-c1');
INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, notes, pending, reviewed)
VALUES ('drill-t0', 'drill-a1', '2026-01-01', -100, 'Drill Gone', 'DRILL', NULL, '', 0, 0),
       ('drill-t1', 'drill-a1', '2026-01-02', -100, 'Drill Shop', 'DRILL', 'drill-c1', 'line one
line two; -- not a comment', 0, 1),
       ('drill-t2', 'drill-a1', '2026-01-02', -100, 'Drill Shop', 'DRILL', 'drill-c1', '', 0, 0),
       ('drill-t3', 'drill-a2', '2026-01-03', 2500, 'Drill Refund', 'DRILL \ BACK', NULL, '', 1, 0);
DELETE FROM transactions WHERE id = 'drill-t0';
INSERT INTO tags VALUES ('drill-g1', 'Drill Tag');
INSERT INTO transaction_tags VALUES ('drill-t1', 'drill-g1');
INSERT INTO transaction_overrides (transaction_id, category_id, notes, reviewed, updated_at, merchant)
VALUES ('drill-t1', 'drill-c2', NULL, 1, '2026-01-03T00:00:00Z', 'Drill Shop Two');
INSERT INTO transaction_splits VALUES ('drill-t2', '[{"categoryId":"drill-c1","amountCents":-60},{"categoryId":"drill-c2","amountCents":-40}]');
INSERT INTO transaction_flags VALUES ('drill-t3', 'drill');
INSERT INTO transfer_pairs VALUES ('drill-p1', 'drill-t1', 'drill-t3', 1, 0);
INSERT INTO payback_links VALUES ('drill-l1', 'drill-t2', 'drill-t3', 1, 0);
INSERT INTO account_balances VALUES ('drill-a1', '2026-01-01', 123556), ('drill-a1', '2026-01-02', 123456);
INSERT INTO holdings VALUES ('drill-a3', 'DRILL', 1.2345678901, 1000, NULL, 1, 1, 'drill-s1');
INSERT INTO investment_flows VALUES ('drill-f1', 'drill-a3', '2026-01-02', 1000);
INSERT INTO net_worth_history VALUES ('plaid', '2026-01-02', 123456, 4200);
INSERT INTO prices VALUES ('DRILL', '2026-01-02', 810);
INSERT INTO goals (id, source, name, target_cents, current_cents, monthly_planned_cents)
VALUES ('drill-go', 'demo', 'Drill Goal', 100000, 2500, 500);
INSERT INTO budget_lines VALUES ('2026-01', 'drill-c1', 5000, 0, NULL);
INSERT INTO budget_settings (id, savings_target_cents, capped_category_ids_json, sinking_funds_json)
VALUES (1, 1000, '[]', '[]');
INSERT INTO view_settings VALUES (1, 'bars', 'last-month');
INSERT INTO preferences VALUES ('drill', 'true');
INSERT INTO saved_filters VALUES ('drill-s1', 'Drill Filter', '{}');
INSERT INTO rules (id, source, criteria_json, actions_json, position)
VALUES ('drill-r0', 'demo', '{}', '{}', 0), ('drill-r2', 'demo', '{}', '{}', 2), ('drill-r1', 'demo', '{}', '{}', 1);
DELETE FROM rules WHERE id = 'drill-r0';
INSERT INTO insights VALUES ('drill-i', 'drill', 'info', 'Drill', 'Drill', '{}', '[]', '2026-01-02T00:00:00Z', NULL);
INSERT INTO recurring_streams VALUES ('drill-rs', 'demo', 'Drill Shop', 'monthly', -100, 'drill-a1', 'drill-c1', '2026-01-02', '2026-02-02');
INSERT INTO recurring_decisions VALUES ('drill-rs', 'confirmed', '2026-01-02T00:00:00Z');
INSERT INTO schedule_entries (id, kind, name, payees_json, amount_cents, amount_varies, cadence_json, anchor, state, updated_at)
VALUES ('drill-se', 'bill', 'Drill Bill', '[]', -100, 0, '{}', '2026-01-02', 'confirmed', '2026-01-02T00:00:00Z');
INSERT INTO schedule_carry VALUES (1, '2026-01-02', '[]', '[]');
INSERT INTO statement_imports VALUES ('drill-si', 'drill-a1', '2026-01-01', '2026-01-02', 0, 123456, '2026-01-03T00:00:00Z');
INSERT INTO merged_imports VALUES ('drill-m1', 'drill-a1', 'drill-t1', '2026-01-02');
INSERT INTO kept_pending_edits VALUES ('drill-k1', 'drill-a1', '2026-01-02', -100, 'Drill Shop', 'DRILL', '{}');
INSERT INTO removed_bank_rows VALUES ('drill-x1', 'drill-a1', '2026-01-02', -100, 'DRILL');
INSERT INTO change_batches (id, at, actor_json) VALUES ('drill-b0', '2026-01-01T00:00:00Z', '{}'), ('drill-b1', '2026-01-02T00:00:00Z', '{}');
DELETE FROM change_batches WHERE id = 'drill-b0';
INSERT INTO change_rows (batch_id, tbl, key_json, before_json, after_json)
VALUES ('drill-b1', 'tags', '["b"]', NULL, '{"name":"b"}'), ('drill-b1', 'tags', '["a"]', NULL, '{"name":"a"}');
INSERT INTO sync_runs (source, started_at, finished_at, ok, counts_json)
VALUES ('plaid', '2026-01-02T00:00:00Z', '2026-01-02T00:00:01Z', 1, '{}');
INSERT INTO check_snapshots VALUES ('drill-a1', '2026-01-02', 123456, -200, 0);
INSERT INTO check_alerts VALUES ('duplicates', 'drill-a1', '2026-01-02T00:00:00Z');
INSERT INTO institution_logos VALUES ('Drill Bank', NULL, '2026-01-02T00:00:00Z');
INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
VALUES ('drill-item', 'Drill Bank', 'not-a-token', '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z');
INSERT INTO plaid_item_accounts VALUES ('drill-a1', 'drill-item');
INSERT INTO plaid_account_links VALUES ('drill-pa', 'drill-item', 'drill-a1', '2026-01-02T00:00:00Z');
INSERT INTO plaid_account_listings VALUES ('drill-a1', '2026-01-02', NULL, NULL, '2026-01-01', '2026-01-01', '2026-01-02', 'failed', '2026-01-02', '2026-01-02');
INSERT INTO plaid_held_accounts (account_id, item_id, held_at) VALUES ('drill-a2', 'drill-item', '2026-01-02T00:00:00Z');
INSERT INTO plaid_link_steps (item_id, seq, command, input_json) VALUES ('drill-item', 1, 'finish', '{}');
INSERT INTO plaid_raw_accounts VALUES ('drill-a1', '{}', '2026-01-02T00:00:00Z');
INSERT INTO plaid_raw_transactions VALUES ('drill-x1', '{"amount":1.0,"pending":false}', '2026-01-02T00:00:00Z');
INSERT INTO plaid_sync_runs (id, item_id, started_at) VALUES ('drill-sr', 'drill-item', '2026-01-02T00:00:00Z');
INSERT INTO plaid_locks VALUES ('drill', '2026-01-02T00:00:00Z');
INSERT INTO plaid_webhook_seen VALUES ('drill-hash', '2026-01-02T00:00:00Z');
INSERT INTO mcp_connections (id, client_id, client_name, user_id, scopes, created_at, last_used_at)
VALUES ('drill-mc', 'drill-client', 'Drill Agent', 'drill-user', 'read', '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z');
INSERT INTO mcp_auth_requests VALUES ('drill-ar', '{}', 'Drill Agent', '2026-01-02T00:00:00Z');
INSERT INTO mcp_idempotency VALUES ('drill-mc', 'drill-key', 'drill-hash', '{}', '2026-01-02T00:00:00Z');
INSERT INTO mcp_previews VALUES ('drill-pv', 'drill-mc', 'drill', 'drill-hash', 1, '2026-01-02T00:00:00Z');
INSERT INTO mcp_usage VALUES ('drill-mc', '2026-01-02', 1, 1);
INSERT INTO agent_runs VALUES ('drill-run', 'drill-mc', 'drill-1', 'Drill Run', '2026-01-02T00:00:00Z');
INSERT INTO oauth_tokens VALUES ('drill', '{}', NULL, NULL, NULL, '2026-01-02T00:00:00Z');
INSERT INTO write_guards VALUES (1);
UPDATE accounts SET closed_on = '2026-01-03', available_cents = 100, credit_limit_cents = 500000, persistent_account_id = 'drill-pid',
  official_name = 'Drill Official', user_name = 'Drill Mine', bank_last_reported_on = '2026-01-02' WHERE id = 'drill-a2';
UPDATE transactions SET provider_category = 'DRILL', logo_url = 'https://example.test/l.png', counterparty = 'Drill Other',
  category_confidence = 'HIGH', authorized_date = '2026-01-01', authorized_datetime = '2026-01-01T00:00:00Z',
  datetime = '2026-01-02T00:00:00Z', location_json = '{}', payment_channel = 'online', merchant_entity_id = 'drill-me',
  website = 'example.test', counterparty_type = 'merchant', counterparty_logo_url = 'https://example.test/c.png',
  counterparty_website = 'example.test', category_primary = 'DRILL', original_description = 'DRILL ORIGINAL',
  bank_merchant = 'Drill Bank'
  WHERE id = 'drill-t1';
UPDATE budget_lines SET source = 'drill';
UPDATE budget_settings SET buffer_target_cents = 2000;
UPDATE change_batches SET counts_json = '{}', undoes = 'drill-b0', undone_by = 'drill-b2', connection_id = 'drill-mc',
  session_id = 'drill-s', tool = 'drill', summary = 'Drill', run_owner = 'drill-mc';
UPDATE change_rows SET before_json = '{"name":"z"}', label = 'Drill', label_date = '2026-01-02', amount_cents = -100;
UPDATE holdings SET cost_basis_cents = 900;
UPDATE insights SET dismissed_at = '2026-01-03T00:00:00Z';
UPDATE institution_logos SET logo = 'drill';
UPDATE mcp_connections SET revoked_at = '2026-01-03T00:00:00Z';
UPDATE oauth_tokens SET tokens_json = '{}', pkce_verifier = 'drill', state = 'drill';
UPDATE plaid_account_listings SET deposits_known_since = '2026-01-01', deposits_checked_on = '2026-01-02';
UPDATE plaid_held_accounts SET session_id = 'drill-s', matched_at = '2026-01-03T00:00:00Z', dismissed_at = '2026-01-03T00:00:00Z';
UPDATE plaid_items SET cursor = 'drill', error = 'DRILL', products = '["transactions"]', institution_id = 'drill-ins',
  consent_expires_at = '2027-01-01', last_synced_at = '2026-01-02T00:00:00Z', sync_requested_at = '2026-01-02T00:00:00Z', link_error = 'DRILL';
UPDATE plaid_link_steps SET done_at = '2026-01-02T00:00:00Z', session_id = 'drill-s';
UPDATE plaid_sync_runs SET cursor_before = 'a', cursor_after = 'b', finished_at = '2026-01-02T00:00:01Z',
  counts_json = '{}', undone_at = '2026-01-03T00:00:00Z';
UPDATE schedule_entries SET category_id = 'drill-c1', account_id = 'drill-a1', amount_from = '2026-01-01', ends_on = '2027-01-01',
  strength = 'weak', counts_from = '2026-01-01';
UPDATE sync_runs SET error = 'DRILL';
UPDATE transaction_overrides SET notes = 'Drill', count_as_spending = 1, date = '2026-01-01';
UPDATE accounts SET balance_missing = 'stale' WHERE id = 'drill-a2';
UPDATE plaid_held_accounts SET answer_json = '{}';
INSERT INTO plaid_kept_removals VALUES ('drill-t1', 'drill-a1', 'drill-item');
UPDATE plaid_held_accounts SET no_balance = 1, waiting_name = 'Drill';
UPDATE accounts SET opened_on = '2026-01-03' WHERE id = 'drill-a3';
