# MCP parity with the app

Rule: every action the owner can take in the app, and every figure shown, is possible through MCP with the same result, the same Undo and one change batch.

Out of scope: linking and removing a bank (including discarding a first link), consent of assistants, operator data.

Parity is not complete. The open rows are below. This table was read from the code on 2026-12-23 and was not run screen by screen. A row marked B or C arrives with that pull request. Remove the mark when it merges.

## Open

| Screen | Action or figure | Reason |
| --- | --- | --- |
| Overview | Pace chart for day, week or year, and compare to average, previous or last year | Not built. `get_overview` gives this month against usual |
| Overview | Flexible spent for a day or week, flexible plan and left | Not built. `get_plan` flexible section may match, not proven |
| Overview calendar | Transfers on a day | Not built |
| Cash flow | Projected rows by category | Not built. `get_cash_flow` returns rows so far |
| Cash flow | Change column and share of income | Not built |
| Cash flow | Upcoming bills in the category panel | Not built |
| Transactions, Review | Net cost, gross and paid back | Not built |
| Transactions | Counted month list and spent in a month | Not built |
| Transactions, merchant | Which rule set a row | Not built |
| Wealth, sync pill | Stale accounts and their count | Not built |
| Budget | Flexible gap against average | Not built |
| Bill page | Last payments | Not built |
| Categories | Transaction count per category | Not built |
| Rules | Duplicate of and blocked by | Not built |
| Rules editor | Matches of an unsaved rule | Not built. A `save_rule` dry run counts only rows that would change |
| Activity | Rows added, updated and removed by a sync run | Not built |
| Connections | History loading percent | Not built. `list_connections` gives `history_ready` |
| Activity | Undo of another assistant's run | Refused on purpose. An assistant may undo only its own run |
| Wealth | Net contributions | Sent even when the app hides it as unreliable. Not fixed |

Deleting several rules at once writes one change batch per rule through MCP. `undo_change` with `change_ids` undoes them together. Whether the app writes one batch or several is not checked.

Not gaps, because the app cannot do them either: setting a budget buffer, and net worth change over a past range.

## Covered

| Screen | Actions and figures | Tools |
| --- | --- | --- |
| Overview | Month flexible spent, usual, drift, projected, review count, sync health | `get_overview` |
| Overview | Past months and years, breakdown, calendar spending | `get_spending` |
| Overview | Bills to pay and next bill, recent transactions | `get_plan`, `get_schedule`, `search_transactions` |
| Overview | Insights and dismiss | `get_overview`, `decide`. Insight figures B |
| Overview | Chart and compare choice | `set_preferences` |
| Cash flow | Income, spent, saved, rate, projected | `get_cash_flow`. Period rows B |
| Transactions | Search, filters, totals | `search_transactions` |
| Transactions | Edit one or many, split, link, delete | `update_transactions`, `split_transaction`, `link_transactions`, `delete_transactions` |
| Transactions | Recurring, add bill, always categorize, saved filters | `decide`, `set_bill`, `save_rule`, `save_saved_filter`, `delete_item` |
| Review | Queue, suggestions, confirm, pick, exclude, undo | `get_review_queue`, `update_transactions`, `undo_change`. Current category B |
| Budget | Lines, sections, totals, rollover, savings, sinking funds | `get_plan` |
| Budget | Averages, suggested amounts, third paycheck | `get_plan` B |
| Budget | Set plan, turn off, funds, copy, bill amount | `set_plan`, `save_schedule_entry`. Settings without a month B |
| Bills and paychecks | List, due dates, status, offers, add, edit, decide, delete | `get_schedule`, `save_schedule_entry`, `decide_schedule_entry`, `delete_schedule_entry` |
| Wealth | Net worth, change, series, groups, account history, include before connected | `get_net_worth`, `set_preferences` |
| Wealth | Balances, rename, hide, close, keep by statement | `list_accounts`, `update_account` |
| Wealth | Value, returns, holdings | `get_investments`. Chart series B |
| Category and merchant pages | Figures, months, weekdays, top merchants | `get_spending` |
| Category pages | Edit, merge, delete, history | `save_category`, `merge_categories`, `list_changes` |
| Categories and Rules | Add, edit, hide, merge, apply, reorder, delete | `save_category`, `save_tag`, `save_rule`, `apply_rules`, `reorder_rules`, `delete_item` |
| Rules | Match counts and unused | `get_reference` B |
| Connections | Status, last check, errors, sync, resume, repaired | `list_connections`, `sync_now`, `resume_connection`, `mark_repaired` |
| Connections | Consent expiry and new accounts | `list_connections` B |
| Connections | Duplicates and merge | `find_duplicates`, `merge_transactions`. Across accounts B |
| Connections | Match bank accounts to history | `get_bank_matches`, `decide_bank_matches` C |
| Activity | List, filters, rows, undo and redo | `list_changes`, `undo_change`, `undo_sync_run`. Object filter and every row B |
| Data | Download everything, download transactions | `export_data` C. Assistant connections and usage are left out |
| Display | Preferences | `set_preferences` |
| Search and keyboard | Same actions as the screens | The tools above |
