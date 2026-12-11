# Monarch feature inventory

Source: Monarch's official connector, read on 2026-12-11. The visual tour in Chrome is still to come. Real figures live in `private/`, which git ignores.

## Data model Monarch exposes

| Entity | Shape | Keep? |
|---|---|---|
| Account | type, subtype, institution, balance, provider (Plaid, MX, Finicity), last sync | Yes. Track the provider per connection. |
| Category | grouped. Each has type (income, expense, transfer), variability (fixed, flexible, non-monthly), rollover flag, disabled flag | Yes. Variability is the best idea here. |
| Budget | "Fixed and Flex": fixed lines, one shared Flex pool, non-monthly lines with rollover | Yes. Simpler than envelope budgeting. |
| Goal | target, current, linked accounts, monthly planned contribution | Yes |
| Recurring stream | merchant, frequency, amount, account, last paid, next forecast | Yes, but detect it ourselves (see gaps) |
| Rule | criteria (merchant eq or contains, statement text, amount range, account) leading to actions (set category or merchant, add tag, link goal, split) | Yes. Add priority, plus a preview before applying. |
| Merchant | normalized name, merge | Yes |
| Tag | free labels | Yes |
| Transaction change history | per-edit audit with batch revert | Yes. Event-sourced edits make undo free. |
| Investments | holdings, period change, benchmark vs S&P / total market / bonds | Yes |
| Net worth, cash flow, spending by category | derived reports | Yes, as views |
| Credit score, real estate, debt paydown, Schedule C | extras | Later |

## Gaps visible from the connector

- **Sync coverage.** Some accounts come through Finicity, and their data can't be shared outside Monarch. One connection needs a reconnect. So connection health has to be a first-class page.
- **Stale recurring streams.** Several streams show a last paid date months old while still forecasting a next date. Nothing flags that a stream has stopped.
- **Budget out of step with reality.** Some fixed lines differ from what actually recurs, and negative rollovers keep compounding without any prompt.
- **Duplicate rules.** The same criteria and action appear more than once. Nothing notices.
- **Generic merchant names.** "Subscription" is stored as a merchant name. Normalization falls short.
- **Income budget counts paydays, not months.** A biweekly paycheck lands three times in some months, so the budget reads "over" when it's just the calendar.

Each gap is a detector candidate for phase 3.

## What to copy

- Fixed, Flex and Non-monthly as category behavior, not separate budgets
- Rules with criteria, actions and a preview, plus a "review" inbox for new transactions
- A change history with batch revert on every bulk edit
- Benchmarks on the investments view

## Still to do in Chrome

- Visual teardown: dashboard, transactions, cash flow sankey, recurring calendar, budget, goals, investments, reports
- Interaction patterns: review flow, rule creation from a transaction, split editor, search and filters
- Typography, color, density, empty states, mobile layout
