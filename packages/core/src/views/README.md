# Views

Every figure a screen shows is computed here, in integer cents. Web lays out and formats. It does no arithmetic. Export each view from core through `views/index.ts`. iOS calls them through the bridge as `core.<exportName>`.

Rounding: each row rounds once to whole dollars. A total rounds its exact cent sum once. A difference subtracts exact cents, then rounds once. Pass `{ whole: false }` to keep exact cents.

So each shown figure is within 50 cents of its exact value, with halves rounding away from zero. Shown parts can miss their shown total by at most $1 for every two parts: `100 × floor((n + 1) / 2)` cents for n parts. Income minus spent minus saved, once rounded, is off by at most $1. Calendar day totals are the exception: they split the rounded total by largest remainder, so they add up to it exactly. With `{ whole: false }` every part adds up exactly. The `*.property.test.ts` files check these rules.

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
