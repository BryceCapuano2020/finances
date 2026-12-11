# Monarch design notes

From monarch.com's public product pages and screenshots, 2026-12-11. We couldn't get into the signed-in app because Apple blocked sign-in in the agent's browser.

## Look

- **Palette.** A warm cream background (about `#FBF7EE`) with white cards on it and a soft shadow. One accent, coral orange (about `#F26B2A`), used for primary buttons, the active tab underline and section eyebrows.
- **Money colors.** Green for income and "remaining", red for expense totals, blue-teal for goals and net worth lines.
- **Type.** A serif for display headings (marketing only). The app itself uses a clean grotesk sans. Numbers are large in tiles and right-aligned in lists. Eyebrow labels are uppercase and letterspaced.
- **Shape.** Rounded cards (about 12px radius), pill chips for categories and tags, thin dividers, lots of air.
- **Emoji per category** in every list. It's cheap identity with no icon set to keep up.
- **Merchant logos** as circular avatars in transaction and recurring lists.

## Layout

- **Desktop.** A left sidebar with Dashboard, Accounts, Transactions, Cash Flow, Reports, Budget, Recurring, Goals, Investments and Advice. A top bar holds the page title, sub-tabs, a date range and Filters.
- **Mobile.** A bottom tab bar with Dashboard, Accounts, Transactions, Cash Flow and Budget. Everything else is under the menu.
- **Stat tile row.** Four tiles in a row (total income, total expenses, net income, savings rate), each with the label under the number. This is the pattern you asked for: label over number, like Strava.

## Signature screens

| Screen | What makes it work |
|---|---|
| Dashboard | Drag-and-drop widgets (net worth, recent transactions, investments, budget), plus a swipeable monthly review |
| Accounts | A net worth line chart with 1M, 3M, 6M, 1Y and ALL. Groups below it (Cash, Investments), each with its change and share of assets |
| Transactions | One searchable list across all accounts, grouped by day with day totals. A "N need review" count with a checkmark per row, and swipe to review on mobile |
| Transaction detail | A sheet with category chips, tag chips, date and notes |
| Cash Flow / Reports | Sankey from income through groups to categories, with amounts and percentages on every node. Sub-tabs Cash Flow, Spending and Income, and three chart types |
| Budget | A row per category with budget, actual and remaining. Remaining is a green pill, under a progress bar. A Forecast / Actual / Budget timeline across months. A summary card for Income, Expenses and Goals |
| Recurring | Bills and Subscriptions cards with "remaining due", each row showing its cadence and "in N days". Calendar or list view |
| Goals | Cards with a photo, target date, current over target, and a green bar |
| Investments | Holdings, top movers, allocation, and a benchmark against the S&P 500 |

## Ethos to keep

- Calm. Nothing shouts except the one coral action.
- Each screen answers one question first, then lets you drill down.
- Review is a daily habit loop: new transactions arrive, you clear the review count, and you're done.

## Where we can do better

- An insights feed that is specific, with numbers, and acts on the gaps in `monarch-inventory.md`
- Connection health as a first-class page
- An investment sleeve page with proposals, theses and an approve button
