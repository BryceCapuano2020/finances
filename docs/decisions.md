# Product decisions

The owner's answers up to 2026-12-21, in order. New ones go in `decisions/`, one file each. Anything in neither place is still open, and gets asked before it is built in.

| Date | Topic | Decision |
|---|---|---|
| 2026-12-11 | Aggregator | Keep Monarch for now, behind an adapter. Replacing it is a later decision. |
| 2026-12-11 | Hosting | Cloudflare, on the $5 Workers plan |
| 2026-12-11 | Surface | Web first, then native iOS |
| 2026-12-11 | LLM runner | Claude API key, called from Cloudflare. Not the Max subscription. |
| 2026-12-11 | Access | Cloudflare Access in front of the whole app, limited to the owner |
| 2026-12-11 | Sleeve account | A new Alpaca Roth or Traditional IRA |
| 2026-12-11 | Execution | The owner approves each batch, then the app places the orders through Alpaca |
| 2026-12-11 | v1 screens | All four groups: Dashboard and Transactions, Budget (Fixed/Flex), Recurring and Cash Flow, Accounts/Net worth and Goals |
| 2026-12-11 | Look | Monarch's structure in a darker, denser theme, closer to a trading terminal |
| 2026-12-11 | Data | Keep our own copy in D1, synced from Monarch on a schedule |
| 2026-12-11 | Edits | Edits stay in our app. Nothing writes back to Monarch. |
| 2026-12-11 | LLM budget | $25/month hard cap. LLM jobs stop when it's reached. |
| 2026-12-11 | Delivery | An in-app feed, plus push notifications for time-sensitive items (now APNs, see Push) |
| 2026-12-11 | Sleeve start | Run virattt/ai-hedge-fund on Alpaca paper for 6 months as the baseline, with a weekly rebalance scored against SPY |
| 2026-12-11 | Baseline runtime | A weekly GitHub Actions cron runs the Python project and pushes results to the API Worker |
| 2026-12-11 | Repo | Private repo `finances`, a TypeScript monorepo. CI with preview deploys, conventional commits and Release Please. No branch protection on the Free plan, so merges go through a script that checks status first. |
| 2026-12-11 | Insights v1 | Budget drift, cash and savings, data hygiene. Recurring and subscription insights are not in v1. |
| 2026-12-11 | Monarch sync | The official MCP server over OAuth, with the Worker as the MCP client |
| 2026-12-11 | Hidden accounts | SnapTrade Personal for brokerage accounts the connector hides |
| 2026-12-11 | v1 done | A daily driver: checked every day instead of Monarch |
| 2026-12-11 | Phone | A native SwiftUI iOS app, started after web v1 lands |
| 2026-12-11 | Web role | Desktop-first. Phone width only needs to stay usable. |
| 2026-12-11 | iOS auth | A Cloudflare Access service token in the iOS Keychain |
| 2026-12-11 | Push | APNs on iOS only. No web push. |
| 2026-12-11 | Baseline data | No paid data plan. financialdatasets.ai has no free tier, so swap ai-hedge-fund's data layer for free sources: SEC EDGAR, plus Alpaca prices and news. |
| 2026-12-11 | LLM use | The paper trader is the only Claude caller in v1 |
| 2026-12-11 | Aggregator (revised) | Replace Monarch with Plaid as the only source. Monarch's categories, rules, budget and goals get imported once, then budgets, goals and categorization live in our app. Monarch code is removed once Plaid sync is live. |
| 2026-12-11 | Monarch off | Keep the Monarch code but switch it off with `MONARCH_ENABLED` (default off). Data comes from a one-time Monarch snapshot until Plaid production is live. |
| 2026-12-14 | SnapTrade | Archived. Plaid is the only live source and Monarch stays as imported history. The code is saved locally on archive/snaptrade and in ~/PersonalProjects/Finances-archive/snaptrade/. |
| 2026-12-11 | Robo investing | Removed completely. The work is saved locally on the `archive/robo-investing` branch and in `~/PersonalProjects/Finances-archive/`. |
| 2026-12-11 | Net worth backfill | Backfill accounts from before they connected so the chart is smooth: cash and card balances are rebuilt backward from transactions, and investments, loans and anything older than the first transaction carry the first known balance flat. Backfill never reaches before the Monarch-to-Plaid switch, since Monarch's history already covers every account. A chart toggle, "Include accounts before they connected", defaults to on. Off shows the raw history. |
| 2026-12-11 | Transfer pairing | Card payments and moves between the owner's accounts are linked as pairs and kept out of spending, cash flow and the savings rate. |
| 2026-12-11 | Review inbox | Unreviewed rows look distinct. Desktop keyboard triage: j and k move, c picks a category, r marks a row reviewed. |
| 2026-12-11 | Merchant cleanup | Store Plaid's merchant name, logo, counterparties, and category with its confidence. Show logos. Low-confidence categories land in review. |
| 2026-12-11 | Tags | Tags on transactions, usable in rules and filters. |
| 2026-12-11 | Search | Search and saved filters on Transactions. |
| 2026-12-11 | Payback linking | Money in from a person within about 14 days of a larger charge is suggested as a payback in review, and confirmed with one key. Linked charges show their net cost, paybacks leave income, and budgets and cash flow count net. Separate from splits. |
| 2026-12-11 | Dashboard v2 | One column, no cards. The headline is spending pace against an average month, then a "Needs you" section that hides when empty, then budget, recent activity, and net worth with investments at the bottom. |
| 2026-12-21 | Pending date | A pending charge shows under its own date on Recent, the same day the calendar uses, with a pending tag. |
| 2026-12-11 | Budget v2 | A savings-target headline with the savings rate. Each category is compared to its 6-month median, with drift shown. Hard caps only on the 2 or 3 chosen categories. Non-monthly costs are sinking funds with a due date and an automatic set-aside. A third paycheck goes to savings. |
| 2026-12-11 | Auto-budget | Planned amounts are suggested in pure core, with no LLM. Flex is the median of 6 complete months, rounded. Fixed is the latest recurring amount. Non-monthly is the 12-month total divided by 12. Transfers, card payments and linked paybacks are excluded. Each month then copies the previous one. |
| 2026-12-11 | Investment performance | Contributions from /investments/transactions, with a time-weighted return against SPY. The price source is the owner's choice, to be asked. |
| 2026-12-11 | Price source | Tiingo free end-of-day prices for SPY. Holdings values come from Plaid. Investments Transactions adds about $1.40 a month for 4 investment items. |
| 2026-12-11 | Out of scope | Splits, iOS, and any Claude call in the app. The MCP server is deferred. Cash runway, liabilities view, price alerts and Plaid portfolio work are not planned. |
| 2026-12-11 | LLM cap | One shared spend ledger in D1. Every Claude call records its cost and checks the month's $25 total first. |
| 2026-12-12 | Plaid cost plan | Banks and cards link with Transactions only, investment institutions with Investments only. Liabilities moves to additional consented products. No Plaid Recurring, Balance or Refresh calls. Dead items are removed. This merges before any production item is linked. |
| 2026-12-12 | Minimal text | Every page shows label, number and marker. Explanations go behind one Details control. Empty states and the single error line may use a few words. |
| 2026-12-12 | Visual foundation | Inter only, no mono or serif. Keep the purple accent. Red is for real overspend only. One line between sections at most. Foundation ships as a preview before merge. |
| 2026-12-14 | Brand | The product is named Ingot. The accent is gold: fills use --accent, text and icons use --accent-text, strokes and focus rings use --accent-line, text on gold uses --on-accent. The repo, packages and Worker keep their names. || 2026-12-12 | Dashboard | Leads with spending pace. Needs you, investments, goals and insights sit in a right rail. Insights and Recurring stop being pages. |
| 2026-12-12 | Recurring | Detected in core from transactions, shown as the Fixed section of Budget. New bills are confirmed once in review. |
| 2026-12-12 | Deposits and big refunds | A Security deposit category of kind transfer stays out of spending. A refund larger than its category's month goes to review instead of bending charts. |
| 2026-12-12 | Budget numbers | One core month summary feeds Budget and Cash flow. No rollover from an open month. No drift before day 8, then only past the larger of $25 and 15%, shown in dollars. |
| 2026-12-12 | Investments | Headline is put in, worth now and gained, with return against SPY. Time-weighted return sits behind Details. No backtested returns. |
| 2026-12-12 | Later | Saved reports, people, merchant aliases, category merge, allocation buckets and a simple forecast follow the pass above. Daily net worth re-pull waits for the owner's yes. |
| 2026-12-12 | Net worth dips | A drop that recovers within 3 days is a disconnection. The chart connects that account's values across it. |
| 2026-12-12 | Paybacks | The pace line ends at Spent. A payback moves to the day of the expense it repays, the latest one in its category within 30 days with room left. A credit with no match comes off its own day. Big refunds stay out of both. |
| 2026-12-12 | Hero figure | Spent counts all spending, fixed bills included. The pace line, the usual line and every compare mode use the same total. Flex left stays a flex figure. |
| 2026-12-12 | Breakdown heading | The heading stays "Breakdown" (or "Spending breakdown"), with the month total on the right. |
| 2026-12-12 | Negative weeks | Spent can go below zero when unmatched paybacks outweigh spending. |
| 2026-12-12 | Paybacks | Never suggested automatically. Marked by hand with P in Review or by a rule. |
| 2026-12-13 | Local CI | CI moves off GitHub Actions to local runs. `scripts/merge-pr.sh` runs the check and Playwright on the PR merged with main, posts a `local-ci` status and merges. A pre-push hook runs the fast checks. Workflows run only by hand. Deploys stay manual. |
| 2026-12-14 | Sign rule | Spending never shows a minus. Money in shows "+" in green. A "+" on a spending change, such as "Spending +$900", is allowed. |
| 2026-12-14 | Whole dollars | Money shows whole dollars by default. Show cents is a preference on a new Settings, Display page. |
| 2026-12-14 | Preferences | Every preference can be read and written through MCP. Enrichments ship as options the user or their agent configures. |
| 2026-12-14 | Sidebar | No numbers in the sidebar. Review shows a dot when items wait, and nothing at zero. |
| 2026-12-21 | Review dot | A dot on a Transactions row means the row is in the Review list. Unreviewed rows that never go to Review have no dot and keep the empty check circle. |
| 2026-12-14 | Bills paid | The sum of actual charges, never the plan. |
| 2026-12-14 | Rows add up | Rows always add up to their totals. Whole dollars use largest-remainder rounding. |
| 2026-12-21 | Payments with people | A row whose category is spending or income counts, whoever is on the other side. A payment to or from a person with no category, or with a transfer category, does not count. Linked paybacks still net once. Excluded stays out. |
| 2026-12-21 | Rows add up | A category shows the same whole-dollar figure on Budget and Breakdown, and the Breakdown slice wins. |
| 2026-12-21 | Rows add up | An individual transaction always shows its own rounded amount on every screen. A total over a list of transactions (day groups, calendar days, Selected day, search, merchant lists) is the sum of the row amounts shown, not rounded separately. Largest-remainder apportioning applies only to rows that are themselves sums: Breakdown slices, Group by Category headings, Cash flow rows and groups, Budget and Plan category rows (which take the Breakdown slice), Bills and Year months. The owner chose this on 2026-12-21: a calendar day matches its own rows, so the month's days may differ from the Breakdown total by a few dollars. |
| 2026-12-14 | Rollover start | Rollover starts at the first month that has a plan. |
| 2026-12-14 | Sync pill | Counts only linked, active sources. |

## Effects on the research recommendations

- Storage is Cloudflare D1, which is SQLite at the edge, plus R2 for raw snapshots. It is not local SQLite.
- The research suggested running `claude -p` on the Max plan. That is replaced by API calls from Workers, with prompt caching and a monthly spend cap.
- Alpaca serves as both the paper account and the live IRA. SnapTrade is still an option for reading holdings at other brokers.

## Batch 4 (2026-12-12)

- The year strip picks the period. The hero counts that period, and the compare chip picks only what to compare it with: usual, the previous period, or the same period last year.
- The year strip shows in Spending and Plan. Wealth and Review ignore the period.
- Every chart comes from one shared module.
- Review inbox moves with the arrow keys. J and K still work.

## Heatmaps (2026-12-12)

- Every heatmap counts all spending, bills included: the calendar, the year strip, the sidebar cells and the calendar day list. Cell, list and strip tie on every day.
- Shades use fixed log bands, the same on every surface and in every month. 0 is no spend, 1 is under $25, 2 under $100, 3 under $400, 4 is $400 or more.
- Bills keep their icon, and their dollars count in the cell.

## Audit decisions (2026-12-12)

- Pending charges count in Spent, the heatmaps and the chart, with a pending tag. A posted row replaces its pending row with no double count.
- (2026-12-21) A pending charge is dropped only for its own posted row: same account, amount and merchant, dated that day or the next. Two bank feed rows are never matched this way, since sync removes the pending row the bank replaced.
- Today stays in the current period. The chart dot reads the date, then "partial".
- A big credit held out of spending shows in Review only. No Details line and nothing extra on the hero.
- One net flex left everywhere: flex planned plus rollover minus flex spent, across all flex categories. It can go negative. The sidebar bar uses the same numbers.
- The period steps from the first month with data through next month. Next month is marked "Upcoming". A compare with no data shows "Not enough history".
- A past month opens as a month overview with no day selected, until a day is picked. The design gets a preview first.
- Several paybacks can fill one charge up to its amount.
- Auto-paired transfers and income rows skip the review queue. Rule-categorized rows still go to review.
- (2026-12-21) Two rows are never paired as a transfer by themselves when the owner or a rule gave either one a spending or income category. A pair the owner confirmed still wins.

## Audit decisions, part 2 (2026-12-12)

- The usual chip stays neutral within the larger of $25 and 15% of usual, the same rule as Budget drift.
- The projection follows the selected compare line and keeps its shape, so it steps on bill days.
- The spending chart has a tooltip with the date, spent to date and the compare value. The hero figure follows the cursor. Arrow keys step through days.
- Breakdown rows open Transactions filtered to that category and month, and the list totals the row. The top 5 and Other stay.
- A budget month with no lines shows every category's actual spending, with Copy last month and Suggest.
- Debt carried in by rollover is capped at one month's plan for that category. Only the debt is capped.
- A goal links to one or more accounts, and saved follows their balances. Goals show a projected date from the monthly plan and a Done state at 100%.
- Assets and debts are decided by account type, not balance sign. Accounts sort by balance within each group.
- Money in gets a + sign and the green tone. Charges stay neutral and transfers stay grey.
- Transactions day headers use the same rule as Overview and the heatmap.
- Amount filters ignore sign. A separate In/Out filter sets direction.
- A category's Type can change after creation. A Security deposit transfer category is seeded. No Budget type explainer.
- 2026-12-21: bank defaults find a category by the name it had before its first rename, so renaming Paychecks changes nothing. A trigger keeps that name in `category_default_names` (migration 0612). Renames made before the migration are not recovered.
- Not built: naming the usual months, dropping outlier months, marking smoothed days, net-negative breakdown rows, showing all categories.

## Product direction (2026-12-13)

- The app becomes open source with a paid hosted tier. Hosted is built after its waitlist reaches 50 to 100.
- Hosted sells convenience only. It has the same features as the open source build, plus bank sync, backups, updates, connection monitoring and support.
- The stance is "for people who don't budget".
- LLM and decision-model integration stays deferred.
- Current work is the trust and speed fix batch.
- Monarch parity is frozen except CSV export, the rule builder, Monarch import and click-through from figures.
- The Plan screen moves to usual first, with budgets optional. The owner delegated this call to the lead. The design gets a preview first.
- The license is decided at launch.
- Price, the investments provider on hosted and any niche are decided at the hosted gate.
- The app gets its own MCP server, and it is a foundation of the hosted product. This reverses the 11 December deferral of the MCP server.
- The MCP server ships in both builds. Hosted runs the endpoint behind sign-in.
- A connected agent gets full read and write access. Permissions follow current MCP practice, and the owner delegated the mechanism to the lead. That means OAuth 2.1 with PKCE, scoped consent, read-only and destructive hints on every tool, an audit log and undo.
- The app itself still makes no model calls. The user's own agent does that work through the MCP server.
- The product surface for agents is the MCP server. Reading documents such as statements, and any other model work, belongs to the agent and scaffolding the user already runs. The app builds none of it.

## MCP server (2026-12-13)

The owner accepted the MCP server design. The full spec is a private doc the owner holds.

- The server has 24 tools shaped around jobs, 12 read and 12 write.
- Two scopes, read and write. Consent offers read alone by default, with write as one tick.
- Every write is logged with before and after values, can be previewed with a dry run and can be undone. Deletes can be undone too.
- The server shows no confirmation prompt of its own. A change over 100 rows needs a dry run first. Each connection may change 5,000 rows a day.
- Every grant stores the list of accounts the agent may see. The picker ships after launch.
- One overview card that renders inside the agent's app is in the first release, built last.
- Statements may be imported only into accounts with no bank feed, at first. The server refuses an import whose balances do not add up.
- The change log is kept for 12 months.
- An agent may not start a bank sync.
- The four packaged jobs ship as skills and as MCP prompts.
- The build follows the trust and speed fixes and lands before the open source launch.
- The name shown inside agents waits for the project rename.
- The consent page, the Connections list, the Activity view and the overview card each get a design preview first.

## Rival sweep (2026-12-13)

The owner answered these after a sweep of rival products. The sweep report is a private file the owner holds.

- The app serves two kinds of individual equally. One has a cushion and watches saving and drift. The other is a tight budgeter who plans every dollar. Couples are out of scope. This replaces the stance "for people who don't budget".
- For tight budgeters the app builds the full plan-every-dollar loop: targets, one unassigned figure and tools to assign money.
- Four areas are built to beat every rival.
  - Reversible agent edits: a change log and undo on every write, previews before saving and narrow consent, then the MCP server.
  - First run: a public demo, a one-field sign-up, the bank link, then backfilled history.
  - The glance: home leads with saving rate and drift against the user's own usual, signed, with the age of the data.
  - Review by exception: transfers and card payments pair themselves, and the queue asks only about rows the app is unsure of.
- A public demo on made-up data is the front door, ahead of any sign-up.
- Hosted is built with no waitlist gate. This reverses the gate of 50 to 100 names.
- Price and the investments provider on hosted were tied to that gate. They are open again and get decided before hosted launches.
- Native iOS moves ahead of the hosted launch. The owner starts an iOS builder session when ready.
- Custom reports, the monthly close, tax category work and long-tail categorizing are left to the user's agent through the MCP server.
- The app sends no email or push at launch. One monthly email is wanted later and is deferred.
- Skipped: more investment depth, bill cancellation and negotiation, couples features, multi-currency, Amazon and receipt detail, and an in-app assistant.
- The app is light as built, so the 11 December Look entry is out of date. The sweep raised no change to the look.

## Round 7 UX decisions (2026-12-13)

- Cash flow lives only as the Spending view switch. Plan > Cash flow goes, and its route redirects there.
- The year strip sits at the top, in the same place on Spending, Cash flow and Plan, and never moves when a period is picked. The Spending chart stays the main element of the page.
- Dark mode is parked.
- Red marks only real overspend against a plan. A higher figure than a comparison, a late goal or a card balance stays neutral.
- No caption sentences anywhere, empty states included.
- One control per job. One search. Reconnect lives on Connections only. A badge counts one thing and says what.
- Destructive and bulk actions show an Undo toast instead of a confirm or a native dialog.
- Past periods show Spent and the comparison only. Upcoming periods show upcoming bills. Days before data starts are not drawn.
- Weeks start on Monday everywhere.
- A saved rule applies to matching existing transactions at once, with Undo. A rule saved from Review clears that merchant's other queued items.
- One account backs at most one goal.
- A category can be merged into another, which is also how delete works.
- Every list row opens its detail.
- Other owner-call findings are decided by the lead, consistent with the above.

## Direction calls (2026-12-13, evening)

- Change log and undo come next after Round 7. Every write, from a person, a rule, a sync or an agent, goes through one path that records who, when, and the rows before and after. An Activity list offers Undo on each change. One Undo reverts a whole rule run. The MCP server builds on this.
- Plan keeps "Against avg month" as the default. "Against plan" becomes plan every dollar: To assign, Income, Assigned, an Assign menu (Fill targets, Copy last month, Avg month), a Target per category, a Needs chip, and Cover on over rows. Every change gets an Undo toast. Sinking funds fold into Non-monthly targets. A Saving group is added.
- Safe-to-spend figures stay banned everywhere. To assign is the only exception.
- Dated events go on a Monday-start month calendar, never in sentences. A copy check flags relative-date phrases.
- Four internal checks, never shown: minutes from sign-up to the first real figure, review items per user per month, page change and filter under 200 ms with first figures within 1 s, and the share of writes that can be undone.
- The app serves people with a cushion and tight budgeters equally. Couples are out of scope.
- A public demo on made-up data is the front door, before any sign-up.
- Hosted comes after the open source launch, with no waitlist gate. Price waits for real Plaid rates. The license stays deferred.
- No email or push at launch.
- Not built: investment depth, bill cancellation, multi-currency, Amazon and receipts, an in-app assistant.
- iOS gets its own session, started by the owner.

## Refunds and the net rule (2026-12-13)

- A refund or payback nets inside its category as soon as it appears. Nothing is held out. Review shows big credits for a look, and Exclude is the only way to keep one out of spending.
- (2026-12-21) A linked payback nets its charge whatever category the payback has, a transfer category included. It nets once. A linked charge or payback is never paired as a transfer by itself.
- A manual edit always wins over a rule or the hold.
- Moving a charge between categories never changes total spending.
- A saved rule applies only to its own rows and never overrides a manual edit.

## iOS start (2026-12-13)

- iOS shares logic by running the bundled TypeScript core in JavaScriptCore. Only the SwiftUI screens are new. See `docs/ios.md`.
- Scope starts small. The ground goes in first, then screens follow one at a time with the owner until iOS matches web.
- Native iOS look with the purple accent.
- Signing uses the owner's free Apple team for now. No TestFlight and no push yet.
- iOS tests join `scripts/merge-pr.sh`, run when a pull request touches `apps/ios` or the shared packages.

- Bills left is the bills still due and unpaid this month, from the recurring streams. A bill paid this month stays paid even if its charge moves to another category. This replaces the earlier rule of plan minus spent per fixed category.

## Hidden accounts (2026-12-14)

- A hidden account leaves net worth and every Wealth figure, Performance included (Return, SPY return, Net contributions, Portfolio value).
- Hiding a debt raises net worth. That is correct.
- Rows shown under Hidden stay out of the card Total and appear dimmed. A card with only hidden rows has no Total.

## Investment figures and sparklines (2026-12-21)

- Return, SPY return and net contributions show only when deposits are known and every included investment account was checked in the last 3 days. Otherwise a deposit could read as a return.
- Performance names its range by the first day it really covers.
- An account sparkline draws nothing for a day without a balance.

## Round 8 decisions (2026-12-14)

- Removes inside the toast window merge into one Undo. Nothing is deleted until the Undo expires. A removed row keeps its space while the pointer stays on the list.
- In the open month, Cash flow draws the paycheck still due as a dashed expected inflow. From savings covers only what that leaves. The Income, Spent and Saved tiles count only money that has landed.
- The change log records every write with before, after and amount. Every batch has an Undo except sync. The log is kept 12 months. The Activity view lives under Settings.
- MCP comes before more features. The order is the bug round, then the change log and Activity view, then the MCP server.
- Each agent session gets one batch id, so one Undo reverts the whole session.
- The first MCP write tools are recategorize, link a refund to its charge, create or edit a rule, and adjust a budget.
- The six concept mocks were approved, with no moments on Wealth.
- Round 8 holds the small items that fold into existing screens. Review shows the effect of each action on the figure before you act. Plan shows Spent per category, with "$18 over" in red on an overspent row. The palette gets typo tolerance, ghost completion and in-place settings actions. Wealth account cards get a sparkline and the data age.
- Round 9 holds the big efforts. These are the Review inbox, the merchant page, Plan by hand, the instant answers palette, First run and the Wealth timeline.
- On hold until MCP ships: the goal page, the Spending year section, Round 8 items 25 to 28 and all of Round 9. Every screen gets an owner preview before deploy.
- After MCP, one PR each, in this order. Transactions show which rule set the category. Plan draws rollover inside the progress bar, with a carried-in deficit as a faded red segment. Wealth stacks net worth by cash, investments and debt. Selecting a rule previews its matches, and the list shows rules that match nothing.
- The shared table with saved views waits until after MCP.

## Product Vision later list (2026-12-14)

- These ship as options after an owner preview: spending gap shading, a Breakdown category that opens its trend, Transactions icons, lighter pending rows and a refund tied to its charge, a merchant spark in the detail panel, collapsing empty categories, budget type shown as an icon, an accent picker, and a dashed projection beside the actuals.
- Gap shading is green under pace and neutral over. Red marks only real overspend.
- The accent picker offers 6 to 8 presets that pass AA in light and dark. Green and red stay reserved.
- The dashed projection is deterministic and never a spendable figure.
- Icons are Lucide only.
- Sparklines appear only on account cards, merchants and categories.

## Spending hero (2026-12-14)

- Spending hero: removed the side column, legend, fills and gridlines; the chip shows arrow and amount only. The 'bills as a band' chart option is removed. Uncategorized money in keeps netting against flexible spent.

## Round 10 scope (2026-12-14)

- Hosting for other people is dropped, so items built for new users or a tight-budget persona are cut.
- Cut: Plan by hand (plan every dollar).
- Cut: first run and onboarding. Demo data covers visitors.
- Cut: instant-answer cards in search. The agent answers over MCP. The recategorize command stays in the palette.
- Later: rollover inside the Plan bar, Review swipe, the Settled log, the People page.
- Merged: the goal page, merchant page and rule source become object pages (one layout: side panel to full page, one key figure, properties in place, one chart, linked records, change log with Undo).
- Merged: net worth by type becomes the Wealth timeline, stacked by cash, investments and debt, with a change bridge. No milestones.
- Paybacks: a person-to-person payment is linked to the charge it covered in Review, suggested and confirmed with one key, and nets in every figure. No requests or settle-up.
- Plan mode shows Spent, never Left. Overspend reads "$18 over" in red. Avg month chips are an arrow plus a number.
- The band chart option stays removed.
- Concept mocks are intent, not pixels. Each phase gets one owner preview from the real app on demo data before deploy.

## iOS deferred (2026-12-14)

- The native iOS app is the phone app, but it is deferred. No iOS work during Round 10. PRs #212 and #214 are closed with their branches kept, to reopen later.

## Statement import (2026-12-14)

- Statements are imported by the agent through the MCP import_statement tool. The app does not parse statement files and has no in-app import card.

## A statement line the feed already brought (2026-12-21, job I)

- A statement line matches a bank feed charge of the exact amount up to 4 days apart, one to one, and is not added again. A line from an earlier statement or a hand entry still needs the same day.

## Round 10 preview (2026-12-14)

- The year heat strip is removed from Plan too. The year lives only in the Spending year section.

## A removed bank connected again (2026-12-21, job I)

- Linking offers the accounts of a removed connection, matched like imported accounts. Confirm moves their history to the new account, so nothing counts twice.

## Action speed budgets (2026-12-15)

- An action is the time from the key press or click to the paint that shows the change. It is `ActionPoint.durationMs`.
- Tiers: in place 100 ms, data swap 200 ms, room change 300 ms. The table lives in `packages/core/src/telemetry/tiers.ts`.
- In place: review.confirm, review.next, review.previous, review.pick-category, review.exclude, review.create-rule, transactions.open, transactions.set-category, transactions.mark-reviewed, transactions.search (per keystroke), search.open, budget.set-planned, category.open, bill.open, rules.save.
- Data swap: transactions.filter, budget.change-month, wealth.change-range, review.undo. Review undo moves to in place when it becomes optimistic.
- Room change: nav.route.
- Production dashboards track the real limit at p75.
- The e2e test (`apps/web/e2e/action-budgets.e2e.ts`) takes the median of 5 runs against 1.5 times the limit, with a 150 ms network. An action that is over the ceiling goes in the known-over list with its measured median. The limit is never loosened.
- The first cold load is excluded. nav.route covers room changes after load.

## Duplicates and merges (2026-12-15)

- Feed-owned rows: agents may merge away or delete a row a live bank feed owns. The removal leaves a tombstone keyed on the provider's transaction id and account, written in the same change batch, so Undo clears it. Sync skips a tombstoned id, and a posted row that replaces a tombstoned pending row is tombstoned too. Options offered: allow and keep it gone, allow and let sync bring it back, refuse. Passed over: Refuse. The migration (0508) runs on deploy, which needs the owner's yes.
- Clashing hand-set categories on a merge: the kept row wins, and the clash is returned in the result as `conflict: {field, kept, removed}`. `on_conflict: "removed"` flips it. Options offered: kept row wins, stop and list the clashes, newest edit wins. Passed over: Stop and list them, and Newest edit wins.

## A pending charge that posts (2026-12-21, job I)

- The posted row takes the bank's posted name, and rules and the bank's category run again. A name or category the owner changed stays, and so do both once the pending row was reviewed.

## Transaction fields (2026-12-15)

- Recurring shows in the transaction panel only for a row that matches an existing stream. Turning it off rejects the stream.
- The split button in the transaction panel is an icon only.
- A merchant rename changes only the displayed name. Rules, streams, merchant pages and duplicate matching use the original name.
- 2026-12-21: bank trailer text (WEB ID, PPD ID, CCD ID, TEL ID, DES, INDN, CO ID) is never read as a person. A line with no name left gets no person rule or person title.

## Numbers agree (2026-12-15)

- Rollover shows on a Plan row as a muted line beside the plan figure. On a phone it wraps under the plan, so that row is taller than the others.
- The Bills card lists fixed bills only, and Bills left counts only that card: it equals the sum of the unpaid rows in it. A quarterly or other non-fixed bill shows its planned amount in its own section and is not in Bills left. The calendar and the projected cash flow still include every bill due, fixed or not.

## Goals scrapped, Plan renamed to Budget (2026-12-15)

- Goals add no value, so they are gone and the Plan room is now Budget. Savings show through Saved and Saving rate in Cash flow and the "to savings" line under Third paycheck. Sinking funds stay. Old goal rows stay frozen in D1 and old Activity entries render as text.

## Undo in Activity (2026-12-16)

- One Undo on a bank sync undoes the whole run, every batch, in one atomic write, and the run shows as undone.
- An undone change shows once in Activity, marked Undone. The undo itself gets no entry of its own. A Redo button on the undone entry reverses the undo. Options offered: Redo button, drop redo, keep the separate undo entries. Passed over: Drop redo, and Keep undo rows.

## New bank connections stay out of Review (2026-12-16)

- New bank connections never appear in Review; they wait in Settings, Connections. The Review dot reflects the review queue only. Reviewing many new connections at once is overwhelming.

## Matching accounts at linking (2026-12-21, job I)

- A linked account is never added as new without review while an imported account of the same type has the same last four digits. When the bank names differ, the review asks and picks nothing.
- Short bank names such as U.S. Bank match on the whole name. An imported account with no known type can match any type when the bank and last four agree.

## Panel never scrolls the page (2026-12-16)

- Opening a transaction never scrolls the page; the panel floats inside the screen and may cover rows.

## Open

- How the Worker stores and refreshes Monarch's MCP OAuth tokens
- SnapTrade setup for the accounts Finicity hides
- The live sleeve size and guardrail numbers, decided after the paper period

## Bills, owner answers on PR 353 (2026-12-17, relayed by the lead)

Match Monarch for now.

- A merchant marked as a bill (Add bill, or a confirmed recurring stream) shows on the Bills card whatever its category type, and counts in Bills left and the card's paid figures.
- Every bill offers Not a bill. For a bill inferred from a Fixed category's charges, the rejection is recorded so it stops being inferred.
- Delete on a category asks where its transactions go and moves them; plan lines, rules and saved filters move with them.
- Panel section titles use the small label style.
- A pending charge added as a bill stays a bill through the sync.

## Assistant figures: usual and savings rate (2026-12-21)

- An assistant tool gives the figure its screen gives, from the same core function. `get_overview` compares with usual by today, as the Overview chip does, and `get_plan` has no savings rate while Cash flow has none.

## Undo shortcut (2026-12-20, relayed by the lead, #569)

- Cmd+Z undoes only while the Undo toast shows. The shortcut sheet says so. There is no undo history.

## Assistant figures: past ranges (2026-12-21)

- A past range answers with that range's figures: net worth is not shifted to today's balance, and portfolio value is the one on the range's last day. `get_net_worth` backfills, as Wealth does by default.

## Group by Category on Transactions (2026-12-20, issue 639, relayed by the lead)

Match Monarch.

- Transactions has a Group control, Day (default, no URL param) or Category (`group=category`).
- Category shows one heading per category with its count and total. Spending comes largest first, with the Other group after it, then Uncategorized, income and transfers.
- Totals come from `categoryGroupsView` in core. A spending heading equals its Breakdown slice and the income heading equals the Cash flow figure. The rows under a heading add up to it by largest remainder.
- A heading opens and closes by click, Enter and Space. `group=category` survives filter changes. Overview's All categories opens Transactions grouped. Recent's All transactions stays by day.

## Assistant search (2026-12-21)

- A search row says when it is split or excluded, and which rows it is linked to whatever its date.
- A search gives `spent_total_cents`, the counted spending of every match, from the same lines as the Transactions totals.

## Menu choices are buttons (2026-12-20, issue 643, relayed by the lead)

Match Monarch for now.

- Choices in the shared select (account filter, Payback picker and every other menu) are buttons named by the account or charge. The selected one has `aria-pressed`.
- The menu is a labelled group, not a listbox. Arrow keys, type-ahead, Escape and Tab behave as before.

## Assistant bank health (2026-12-21)

- The assistant reads each bank's last check and error from its own connection, with the rules the sync pill uses. A bank that needs a sign-in is never reported as synced.

## Excluded rows in the list (2026-12-20, issue 641, owner via the lead)

- An excluded transaction shows a quiet "Excluded" tag next to its name and a muted amount, like Monarch.
- A refund keeps its plus sign (+$15). Only the tone is muted.
- The day total counts only counted rows. Split rows and pending rows follow the same rule, and pending rows keep Pending.
- Which rows count is `isExcluded` in `packages/core`.

## Bills status and rollover debt (2026-12-20, #852, #854)

- A bill with no payment shows Unpaid before its due date and Late after it. The status is never blank.
- The Bills header counts paid per category up to its plan, so paid is a part of the total.

## Imported charges and their bank copies (2026-12-22, #949)

- Imported and bank rows pair one to one by account and exact amount, nearest date first, at most 4 days apart. The name only breaks ties between equally near rows. A paired row is sure, not likely, so connecting a bank no longer leaves both copies. The bank row stays and takes over the imported row's hand-set fields.
- Two real charges of one amount on one day that both sources saw stay two rows. An imported row with no bank partner stays.
- Rows already doubled are repaired on the next sync through the change log, so Undo works. Not built yet (#949).
