# Views

Every figure a screen shows is computed here, in integer cents. Web lays out and formats. It does no arithmetic. Export each view from core through `views/index.ts`. iOS calls them through the bridge as `core.<exportName>`.

Rounding: `apportionShown` in `rounding.ts` is the only way to round a set of rows to whole dollars. A total rounds its exact cent sum once, and its rows are apportioned to that total by largest remainder, so every shown total equals the sum of the rows under it. Rows of either sign work. A difference (Up and Down) subtracts the two shown figures beside it. Pass `{ whole: false }` to keep exact cents.

A category's Spent on Plan rows is the Breakdown's slice for it, so one category shows the same dollars everywhere. Each row lands within a dollar of its exact value. `rows-add-up.property.test.ts` checks every grouped figure set a screen shows: day groups, Group by Category, Breakdown, Cash flow, Up and Down, Bills, Budget sections and the Wealth change.

| Function | Input | Feeds |
|---|---|---|
| `planView` | snapshot, month, `{ showUnused, keep, whole, averages, today, historyFrom }` | Plan: sections (Fixed, Flexible, Non-monthly, Unplanned), rows (Plan, Rollover, Spent, Left, Over), section headers and top figures |
| `planRowView` | plan, rollover, spent | One Plan row |
| `billsView` | snapshot, month, today, `{ whole }` | Plan bills: rows, header paid, Bills left, edit value |
| `billMatches` | plan, due date, payment | The bill match rule |
| `monthBreakdown` | snapshot, month | Spending Breakdown rows and total, Uncategorized netted |
| `calendarView` | snapshot, month, today | Spending calendar: day totals that add to the Breakdown total, future bills apart |
| `cashFlowViews` | snapshot, from, to, today | Cash flow So far and Projected: headline, chart nodes, table |
| `accountFilterOptions` | snapshot | Transactions account filter list |
| `accountFilterIds` | options, account id | The account ids a listed account covers |
| `breakdownView` | snapshot, from, to, `{ whole }` | Breakdown card: slices (Other last, rows inside), total rounded once. `periodBreakdown` is its slices |
| `categoryGroupsView` | snapshot, listed rows, `{ whole }` | Transactions grouped by category: headings (spending largest first, Other group after, then Uncategorized, income, transfers), each heading total equal to its Breakdown slice or Cash flow figure, rows that add to it by largest remainder |
| `shownCents`, `totalShownCents`, `differenceCents`, `ratePercent` | cents | Row, total, difference and rate rounding |
