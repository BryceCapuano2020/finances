# MCP parity with the app

Rule: every action the owner can take in the app, and every figure shown, is possible through MCP with the same result, the same Undo and one change batch.

Out of scope: linking and removing a bank (including discarding a first link), consent of assistants, operator data.

The second audit used the app in demo mode on 2026-12-23. Every screen, object page and main panel was opened in a browser, and figures were compared with tool output over the same data. It found three missing figures, now covered: the amount on each change, days left in the month, and every match behind "Show all" in the rule editor.

One row is open, on purpose. Limits of the audit: actions were matched to tools from the controls on screen and were not each performed in the app, and linking flows were not run.

## Connections limited to some accounts

A limited connection sees only its accounts. It gets the figures a household with only those accounts would get. Naming another account reads as not found. Its sync state comes from its own banks, and it gets no sync error text.

It can still change settings that belong to the whole household. It can change the plan, add, rename, regroup or turn off a category, rename a tag and change preferences. These changes also change how the other accounts count. They are allowed. They edit no transaction, account or rule of another account, and Undo reverses them.

It cannot reorder rules, delete tags, or save a rule that names no account. It cannot delete, merge or relink a row that is tied to another account. It gets no insights, net worth history, export or bank connections.

## Open

| Screen | Action or figure | Reason |
| --- | --- | --- |
| Activity | Undo of another assistant's run | Refused on purpose. An assistant may undo only its own run |

Deleting several rules at once writes one change batch per rule through MCP. `undo_change` with `change_ids` undoes them together. Whether the app writes one batch or several is not checked.

Not gaps, because the app cannot do them either: setting a budget buffer, net worth change over a past range, and history loading percent. The server never sends a percent, so the app shows "Gathering" as `list_connections` does with `history_ready`.

## Covered

| Screen | Actions and figures | Tools |
| --- | --- | --- |
| Overview | Month flexible spent, usual, drift, projected, review count, sync health | `get_overview` |
| Overview | Past months and years, breakdown, calendar spending | `get_spending` |
| Overview | Bills to pay and next bill, recent transactions | `get_plan`, `get_schedule`, `search_transactions` |
| Overview | Insights and dismiss | `get_overview`, `decide` |
| Overview | Chart and compare choice | `set_preferences` |
| Cash flow | Income, spent, saved, rate, projected | `get_cash_flow` |
| Transactions | Search, filters, totals | `search_transactions` |
| Transactions | Edit one or many, split, link, delete | `update_transactions`, `split_transaction`, `link_transactions`, `delete_transactions` |
| Transactions | Recurring, add bill, always categorize, saved filters | `decide`, `set_bill`, `save_rule`, `save_saved_filter`, `delete_item` |
| Review | Queue, suggestions, confirm, pick, exclude, undo | `get_review_queue`, `update_transactions`, `undo_change` |
| Budget | Lines, sections, totals, rollover, savings, sinking funds | `get_plan` |
| Budget | Averages, suggested amounts, third paycheck | `get_plan` |
| Budget | Set plan, turn off, funds, copy, bill amount | `set_plan`, `save_schedule_entry` |
| Bills and paychecks | List, due dates, status, offers, add, edit, decide, delete | `get_schedule`, `save_schedule_entry`, `decide_schedule_entry`, `delete_schedule_entry` |
| Bills and paychecks | The day a new entry is owed from | `get_schedule` as `counts_from`, read only |
| Wealth | Net worth, change, series, groups, account history, include before connected | `get_net_worth`, `set_preferences` |
| Wealth | Balances, rename, hide, close, keep by statement | `list_accounts`, `update_account` |
| Wealth | Value, returns, holdings | `get_investments`, `get_holdings` |
| Category and merchant pages | Figures, months, weekdays, top merchants, older months of a category | `get_spending` |
| Person pages | In, out, net, averages, months, rows | `get_spending` with `person`, `search_transactions` with `person` |
| Rule pages | Matches, since, months, average, rows | `get_reference` with `rule`, `search_transactions` with `rule` |
| Holdings | Loading or failed | `get_holdings` |
| Category pages | Edit, merge, delete, history | `save_category`, `merge_categories`, `list_changes` |
| Categories and Rules | Add, edit, hide, merge, apply, reorder, delete | `save_category`, `save_tag`, `save_rule`, `apply_rules`, `reorder_rules`, `delete_item` |
| Rules | Match counts and unused | `get_reference` |
| Connections | Status, last check, errors, sync, resume, repaired | `list_connections`, `sync_now`, `resume_connection`, `mark_repaired` |
| Connections | Consent expiry and new accounts | `list_connections` |
| Connections | Duplicates and merge | `find_duplicates`, `merge_transactions` |
| Connections | Match bank accounts to history | `get_bank_matches`, `decide_bank_matches` |
| Activity | List, filters, rows, undo and redo | `list_changes`, `undo_change`, `undo_sync_run` |
| Data | Download everything, download transactions | `export_data`. Assistant connections and usage are left out |
| Display | Preferences | `set_preferences` |
| Search and keyboard | Same actions as the screens | The tools above |
| Overview, Budget | Pace chart for day, week, month and year, compare, projection, flexible plan and left, days left | `get_spending` with `pace` |
| Overview calendar | Transfers on a day | `get_spending` |
| Cash flow | Projected rows, change, share of income, upcoming bills | `get_cash_flow` |
| Transactions, Review | Net cost, gross and paid back, which rule set a row | `search_transactions`, `get_review_queue` |
| Transactions | Counted month list and spent in a month | `search_transactions` with `counted_month` |
| Wealth, sync pill | Stale accounts | `list_accounts` |
| Budget | Flexible gap against average | `get_plan` |
| Bill page | Last payments | `get_recurring` |
| Categories | Transaction count per category | `get_reference` |
| Rules | Duplicate of, blocked by, matches of an unsaved rule up to 1,000 | `get_reference` |
| Activity | Rows added, updated and removed by a sync run | `list_changes`, to connections that see all accounts |
| Wealth | Net contributions, marked when the app hides it | `get_investments` |
| Activity | Amount on each change | `list_changes` |
| Connections | Accounts under each bank | `list_accounts`, joined by institution as the screen does |
