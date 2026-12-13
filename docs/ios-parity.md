# iOS parity checklist

iOS matches web when every row here is Done on `main`. A new web feature adds a row. Desktop keyboard and hover features map to touch: swipe actions, context menus, drag to scrub, edit mode.

## Shell (Wave 1)

| Feature | iOS form | Status |
|---|---|---|
| Rooms with live figures (Spending heat, Review count, Wealth sparkline) | Tab bar with figures | Todo |
| Sub-pages with badges, settings gear | Segmented control, gear | Todo |
| Year strip, period kinds, period carries across rooms | Strip sheet, shared period state | Todo |
| Sync pill and stale alert | Toolbar pill linking to Connections | Todo |
| Offline strip | NWPathMonitor banner | Todo |
| Undo toast, one at a time | Undo toast | Todo |
| Command palette | Search sheet | Todo |
| Demo mode with local edits | Demo switch | Todo |
| Optimistic edits with rollback | Store write path | Todo |

## Spending (Wave 3)

| Feature | iOS form | Status |
|---|---|---|
| Spending and Cash flow switch | Segmented control | Todo |
| Hero figure, period title, Upcoming, compare chip | Hero | Todo |
| Pace chart with projection, bills band, scrub | Swift Charts, drag to scrub | Todo |
| Customize chart type and compare, saved server-side | Menu | Todo |
| Side stats, bills left, days left | Figures | Todo |
| Breakdown with Other, tap to filtered transactions | List | Todo |
| Calendar grid, day lists, transfers group, pending | Month grid and list | Todo |
| Cash flow tiles | Figures | Todo |
| Sankey with levels, compare, table, projected | Flow chart and table | Todo |
| Category panel with sorts, upcoming bills, plan slider, apply | Sheet | Todo |

## Transactions (Wave 2)

| Feature | iOS form | Status |
|---|---|---|
| Paged list by day with day totals | List | Todo |
| Row: logo, title, pending, paid back, transfer, tags, check, tone, reviewed | Row, swipe to mark reviewed | Todo |
| Filters: search, account, category, tag, direction, to review, amount, dates | Search and filter sheet | Todo |
| Saved filters: apply, save | Chips | Todo |
| Counted-month scope from Breakdown and Plan | Scope chip | Todo |
| Category picker with Undo | Picker sheet | Todo |
| Detail: category, payback link, tags, notes, reviewed | Detail screen | Todo |
| Rule offer after a category change | Banner | Todo |

## Review (Wave 2)

| Feature | iOS form | Status |
|---|---|---|
| Queue, count, progress, all reviewed, returned items | Card stack | Todo |
| Card with suggestions, Other picker | Card | Todo |
| Confirm, Exclude, Rule with bulk apply | Buttons and swipes | Todo |
| Undo stack, previous and next | Toolbar | Todo |
| Next list | List | Todo |
| Insights with dismiss | List | Todo |

## Plan (Wave 3)

| Feature | iOS form | Status |
|---|---|---|
| Month periods, against avg month or plan | Segmented control | Todo |
| Pace tiles and third paycheck | Figures | Todo |
| Groups with spent, avg or plan, chips, rollover, bars | List | Todo |
| Plan edit per category | Money field | Todo |
| Bills checklist | List | Todo |
| Show unused, turn off and on | Edit mode | Todo |
| Suggest a budget, copy last month | Sheet | Todo |
| Sinking funds | List with add and remove | Todo |
| Goals: cards, projected, late, done | List | Todo |
| Goal editor with accounts, delete with Undo | Form | Todo |

## Wealth (Wave 2)

| Feature | iOS form | Status |
|---|---|---|
| Net worth chart with ranges and scrub | Swift Charts | Todo |
| Include accounts before they connected | Switch | Todo |
| Stale accounts | Disclosure | Todo |
| Investment performance against SPY | Chart and figures | Todo |
| Accounts by type with totals, tap to transactions | Grouped list | Todo |
| Rename, hide and show with Undo | Swipe and context menu | Todo |

## Settings (Wave 3)

| Feature | iOS form | Status |
|---|---|---|
| Categories list | List | Todo |
| Category editor with groups, types, rollover, hide | Form | Todo |
| Merge into another category with Undo | Action | Todo |
| Rules list with flags and unused cleanup | List | Todo |
| Reorder rules with Undo | Edit mode move | Todo |
| Rule editor with live preview, apply, delete | Form | Todo |
| Connections list with status | List | Todo |
| Connect and reconnect banks | Plaid Link iOS SDK | Todo |
| Remove an institution with Undo | Swipe | Todo |
| SnapTrade connect | ASWebAuthenticationSession | Todo |
