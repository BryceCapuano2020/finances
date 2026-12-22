# Schedule: bills, paychecks and subscriptions

Owner, 2026-12-21, on the previewed screen: "yes build it. should be modular and mcp editable".

This replaces guessing with a stored list. The owner confirms each entry once. Detection only suggests. It changes the 2026-12-12 decisions "Recurring: Detected in core from transactions" and that Recurring stops being a page. PR 1 logs both in their own file under `docs/decisions/`.

## The rules
1. An entry says who, how much, how often and when next. The owner, the web app and the MCP tools can add, edit, end or delete one. Sync can only add suggestions. It never changes or removes an entry the owner confirmed or edited.
2. One payment settles one due date. A payment is never used twice, and an entry never takes a payment meant for another.
3. Every figure about bills, paychecks and subscriptions comes from this module. No other file guesses a cadence, a due date or a next paycheck.
4. A strong suggestion counts in figures and is marked as suggested until it is confirmed or dismissed. A weak one only shows on the list. So nothing disappears before the owner has looked at the list.
5. Money is integer cents, dates are ISO days in the owner's time zone, and the module is pure.

## The module: `packages/core/src/schedule/`
Only `index.ts` is imported from outside. A boundary test enforces that, and that the module imports nothing from budget, flows, insights or views.

```ts
type Cadence =
  | { every: "week"; interval: 1 | 2 | 4 }
  | { every: "month"; interval: 1 | 2 | 3 | 6 | 12; day: number | "last" }
  | { every: "half-month"; days: [number | "last", number | "last"] };

interface ScheduleEntry {
  id: string;
  kind: "paycheck" | "bill" | "subscription";
  name: string;
  payees: string[];
  categoryId: string | null;
  accountId: string | null;
  amountCents: number;
  amountVaries: boolean;
  amountFrom: IsoDate | null;
  cadence: Cadence;
  anchor: IsoDate;
  endsOn: IsoDate | null;
  state: "suggested" | "confirmed" | "dismissed";
  strength: "strong" | "weak" | null;
}

interface Due {
  entryId: string;
  dueOn: IsoDate;
  expectedCents: number;
  paidCents: number;
  status: "paid" | "part-paid" | "due" | "late";
  payments: { transactionId: string; cents: number }[];
}

type ProposedEdit =
  | { entryId: string; reason: "amount"; amountCents: number; since: IsoDate }
  | { entryId: string; reason: "ended"; endsOn: IsoDate }
  | { entryId: string; reason: "payee"; payee: string };

dueDates(entry, from, to): IsoDate[]
settle(entries, transactions, from, to, today): Due[]
suggest(transactions, entries, today): ScheduleEntry[]
proposeEdits(entries, transactions, today): ProposedEdit[]
nextPaycheck(dues, today): Due | null
unpaid(dues, from, to): Due[]
```
Small files: `cadence.ts`, `settle.ts`, `suggest.ts`, `payee.ts`, `figures.ts`, each with its tests.

## Settling payments
- Candidates have the entry's sign and match one of its payees, or its category when it is the only entry in that category. A renamed payee is recognized from the amount, the dates and the kind, whether or not the entry has an account or a category. Payees compare without case, punctuation, processor prefixes, store numbers or legal endings. A renamed merchant matches by its original name.
- A regular paycheck, within 25 percent of the expected pay, follows the three bill rules below. It may settle the next pay date up to 7 days early, or half a cycle for cadences under two weeks. It settles the oldest unpaid past pay date that was owed and is less than one cycle before it.
- A second regular deposit in one pay period is extra and does not settle the next pay date early. It may still arrive 3 days early as a shifted date.
- Pay further than 25 percent off goes to the nearest unpaid pay date, up to 20 days after it for monthly or longer cadences and half a cycle for shorter ones. How early it may come is under the paycheck rules below.
- A bill or subscription payment within 7 days of a due date, early or late and the seventh day included, goes to that date. So Nov 26 pays a Dec 3 bill, and Nov 25 pays an unpaid November. For cadences under two weeks the reach is half the cycle, rounded down, and that last day is included too. Rent sent on the 30th pays the 1st. One rent payment never pays two months.
- Otherwise it pays the oldest unpaid past date that is less than one full cycle before it, so a payment 17 days late still pays its own month. Payments take these dates in the order they were made.
- A past date counts as unpaid only if it was owed: it is on or after `anchor`, or the entry had a payment before it. So a first payment made early does not pay a month nobody was tracking.
- With no such date, a payment goes to the nearest unpaid due date within 20 days, or half a cycle for shorter cadences.
- Two entries that share a payee split the payments by amount first, then by date.
- Parts add up. Two halves pay a bill, and one half is `part-paid`. A roommate's payback does not make a paid bill unpaid: settling uses the full charge, and spending uses the net.
- `amountVaries` accepts any amount from that payee. Otherwise an amount within 25 percent settles it.
- For bills and subscriptions, an amount further off still settles the due date when no other entry shares the payee, and a price change is suggested as an edit. This does not apply to a payee that also charges for other things, meaning one with a payment in the last 3 cycles that settled no due date. There, a $60 order never pays a $15 membership. A larger payment is `paid`. A smaller one is `part-paid`. A bill never shows Late when money went out for it.
- A paycheck exactly halfway between two pay dates pays the earlier unpaid one.
- `amountCents` carries the sign of its transactions. `expectedCents` and `paidCents` are sizes, never negative.
- A paycheck expects the regular amount. Before its date has passed, only a payment from the entry's own payee within 25 percent of it settles the date early. A payment on the date, or within 3 days of a date that has passed, settles it from half the expected pay up, so a raise or a short check never stays late and a small reimbursement settles nothing. A new amount is offered as an edit. A bonus never moves the next payday. Several deposits on one pay date are one paycheck.
- A paycheck due today that has not posted stays expected for 3 days.
- A pay or due date on a weekend or bank holiday may arrive up to 3 days either side. This widens matching only. It does not delay Late.
- A missed date counts as late only while no later date of the same entry has been paid. Rent missed in March clears once April is paid. Two unpaid months in a row still show the older one. This holds for the status, `next_due` in any range, Bills still to pay and the count of missed dates.
- `amountFrom` is the date the amount applies from. Empty means always, and new and carried entries are empty. Changing the amount sets it to today. Accepting an offered amount sets it to the edit's `since`. A date before it, or one paid entirely before it, is paid by any payment from the payee near the date. From it on, the 25 percent rule applies. Undo restores it.
- Late starts the day after the due date with nothing paid, weekends included (decision 2026-12-20). A late payment then turns it `paid`. An entry with 3 missed dates in a row suggests that it ended. It never ends by itself.

## Figures
- Every confirmed bill, and every strong suggestion, due this month shows on the Bills card and counts in Bills still to pay, whatever its category type or cadence. This follows the 2026-12-17 decision on confirmed streams and replaces the fixed-only rule of 2026-12-15. A quarterly or yearly bill counts in the month it is due and in no other month. The owner confirmed this on 2026-12-21, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 logs it in its own file under `docs/decisions/` as a change to the 2026-12-15 Bills card rule, with those words. Until PR 4 the old rule stands.
- Paid in the Bills header counts each bill up to its expected amount, so paid is a part of the total (2026-12-20). The row and Spent still show the full charge.
- `figures.ts` owns these sums.

## Suggestions
Precision first. A person should agree with at least 9 of 10 suggestions.

- Cadence and amount are read as of a payer's last payment, so they never change while nothing new arrives. Today only drops a payer that went quiet and turns strong to weak.
- A payment a cadence cannot explain counts against it more than a date with no payment. The 15th is always tried as a twice-a-month day.
- From the last 13 months of counted transactions, counted back from the newest one. A payer is its name or its bank text. Bank text joins two names only when one stops before the other starts (one charge of overlap at most) and the joined dates around the change still make one rhythm. A new category at the change is allowed only when the account stays and the amount stays within 10 percent. Text that overlaps for any pair of names, or changes category without carrying on, belongs to nobody and joins or hides nothing. A second name that takes over the same amount on the same day is one payer.
- Money in counts only with an income code or category. Interest, dividends, rewards, refunds, paybacks and transfers never do.
- Money out is a bill with a rent, utility, loan, insurance, gym or subscription code or category. A bill category wins over a transfer code.
- Gas, cafes, restaurants, bars, groceries, liquor, transit and rides are never suggested, by category or by code. A confirmed entry in the same category does not change that for another payee.
- A cash withdrawal, known by its bank code, category or bank text, is never a bill.
- A charge with no category and no bank code is strong only when one steady biller is plain: at least 3 charges, with at most one price change within 25 percent, under a name that is not a word like check or withdrawal.
- Two charges less than 20 days apart count as extra. A monthly series has at most one.
- Shops and other everyday spending count only as a membership. That is the exact same amount at least 4 times on a monthly date.
- Bills are read from the last 6 months first. The full history is used when that gives nothing, or gives a long or unknown cycle.
- Rent is named after the person in the bank text, not the bank that sent it.
- SUBSCR or MEMBERSHIP in the bank text, or a bank text ending in SUB, counts like a bill category.
- Rent and mortgage are read by category and amount, whoever the bank names. A rent payee's other rows of about that amount near that day are rent too. Two payees paid side by side are two rents. A charge within a day at one amount is a copy when one row is imported and the other synced, or one payee is the sending bank.
- A rent or mortgage that stopped is dropped once another in its category has started since. Other bills in one category live side by side.
- A bill charge repeated a day later counts once. Extra small charges beside a bill are ignored.
- With nothing saying it is a bill, it needs a steady amount and one charge at a time, monthly or every 4 weeks. Weekly needs 8 identical amounts.
- A cadence follows the last 8 dates and allows a miss, an extra or a shifted date. Quarterly and longer need a bill code or category.
- One payer has one entry at its newest price. Two amounts are two entries only when both are charged in the same months.
- Weak and on the list: two or three charges of a bill about a month apart, one insurance charge with cadence unknown and no next date, a steady subscription that turned irregular, and anything quiet for more than 1.5 cycles.
- More than 3 missed dates drops it from the list.
- Strong means a recent payment within 1.5 cycles and a steady amount, or a bill or income signal.
- Never suggest what the owner already has. A dismissed or quiet entry hides a suggestion only when the payee or bank text matches. The same amount and day is never enough. A new name offered as an edit is not suggested while the offer stands.
- A new payee name is offered as an edit after two charges on the due date. One is enough when the names share their main words, the amount is close and the day matches. That payee is then not suggested.
- An ended entry counts 0 for the year ahead.
- Existing data moves once: confirmed recurring decisions become confirmed entries, rejected ones become dismissed. Imported streams are used only when recent transactions support them.

- In an `amount` edit, `since` is the date of the first payment at the new price and `amountCents` keeps its sign.
- `suggest` returns new entries only. `proposeEdits` returns changes to existing ones: a new price from the payment that showed it, an end after 3 missed dates with `endsOn` at the last paid due date, or a new payee name. It never applies one. Accepting an edit goes through `saveScheduleEntry`, and an end goes through `decideScheduleEntry`. `get_schedule` and the screen show them beside their entry.

## Storage and editing
- D1 table `schedule_entries`, next free migration number in the Ledger range, tracked by the change log.
- Commands in `packages/core/src/commands`: `saveScheduleEntry` (create or edit), `decideScheduleEntry` (confirm, dismiss, end) and `deleteScheduleEntry`. The web routes and the MCP tools call the same commands. Every change records who made it and can be undone from Activity and through MCP.
- MCP, following the existing preview and confirm flow:
  - `get_schedule`: entries with state, next date, status, yearly cost, and what is due before the next paycheck. Filters: kind, state, date range.
  - `save_schedule_entry`, `decide_schedule_entry`, `delete_schedule_entry`. Several entries in one call, so an assistant can confirm the whole list.
  - `get_recurring` and the bill switch keep answering from the new module for one release, and say what replaces them.
  - Tool text says when a figure is suggested and not confirmed.
  - A test proves that everything the screen can do, a tool can do.

## Contract for PR 2
Fixed before the code, so the checks can be written first. A change here is a change to the spec.

Table `schedule_entries`: `id`, `kind`, `name`, `payees_json`, `category_id`, `account_id`, `amount_cents`, `amount_varies`, `cadence_json`, `anchor`, `ends_on`, `state`, `strength`, `updated_at`. Tracked in the change log as entity `setting`, prefix `schedule:`, labelled by name.

Ids: an entry added by hand is `manual:<uuid>`. A suggestion's id is derived from its kind and first normalized payee, so the next sync finds the same row and never adds a second.

Sync, after transactions are stored: insert new suggestions, refresh or remove rows still `suggested`, and touch nothing `confirmed` or `dismissed`. Its writes are logged as sync and are not undoable, like other sync writes. A suggestion is written only if the owner's entries have not changed since sync read them. Otherwise sync reads again.

Routes, camelCase, under the same prefix as `/recurring`:

| Route | Body | Answer |
|---|---|---|
| `GET /schedule?from=&to=` | none | `{ entries, dues, edits }`. The range defaults to this month |
| `POST /schedule` | `{ entries: EntryInput[] }`, no ids | `{ ids, changeId }` |
| `PATCH /schedule/:id` | any fields of `EntryInput` | `{ changeId }` |
| `POST /schedule/decide` | `{ decisions: Decision[] }` | `{ changeId }` |
| `DELETE /schedule/:id` | none | `{ changeId }` |

- `EntryInput`: `kind`, `name`, `amountCents` and `cadence` and `anchor` are required to create. `payees` defaults to the name. `categoryId`, `accountId`, `endsOn` default to null and `amountVaries` to false. `state` and `strength` are never accepted.
- `amountCents` is not zero, positive for a paycheck and negative for a bill or subscription. A wrong sign is refused, not flipped.
- `Decision`: `{ id, decision: "confirm" | "dismiss" | "end", endsOn? }`. `endsOn` is allowed only with `end` and defaults to the later of today and `anchor`.
- Creating or editing an entry makes it `confirmed`. Confirming an ended entry clears `endsOn`. Delete works on any state. Deleting a suggestion lets sync suggest it again, and dismissing it does not.
- One call is one change with one undo. If any item is invalid or unknown, nothing is written. At most 100 items.
- Adding an entry removes any suggestion that shares a normalized payee and has the same kind, or the same sign and an amount within 25 percent, in the same change. Undo brings the suggestion back. So nothing counts twice between syncs.
- Undoing a delete after sync has suggested the same id again is refused as `stale`.
- `endsOn` before `anchor` answers 400.
- Bad input answers 400 with a message naming the field. An unknown id answers 404.

MCP tools, snake_case, through `commandTool` with the usual dry run, `expected` and change id:
- `get_schedule`: `kind?`, `state?`, `from?`, `to?`. Returns `entries` (every field, `next_due`, `status`, `yearly_cents`, `suggested`), `edits`, and `before_next_paycheck` (`paycheck`, `unpaid`, `total_cents`). Entries tied to an account the connection may not read are left out.
- `save_schedule_entry`: `entries`, each with the `EntryInput` fields plus an optional `id` to edit. Categories and accounts by name or id, as in `save_rule`.
- `decide_schedule_entry`: `decisions`, as above.
- `delete_schedule_entry`: `ids`. Marked destructive.
- Writes need `ledger:write`. An entry tied to an account the connection may not change is refused with `account_not_allowed`.
- A `schedule:` change belongs to its entry's account, both before and after the change, even when only one field changed. `list_changes`, session and group undo and single undo all follow it, so a connection never reads or undoes an edit to an entry in an account it may not use. The account rules from #971 read only the logged row, so for `schedule:` rows the store looks the entry up, or the last logged whole row when it was deleted. A limited connection still sees and can undo its own one-field edits. An entry with no account is open to every connection.
- `yearly_cents` carries the sign of `amount_cents`.

`setBill` and `decide` keep their routes and tools until PR 4, unchanged, on the old tables. PR 5 carries over anything decided there in the meantime. The carry remembers which entries each old switch made. A later flip of that switch changes those entries and never adds a second.

## The screen
`Bills and paychecks`, opened from Budget's Bills card and from the command palette. Three groups: Paychecks, Bills, Subscriptions. Each row: logo, name, how often, amount, next date, status, and Confirm or Edit. Suggested rows come first. A row with a problem says so in a few words, such as `No charge since Nov 3`. Confirm all works on the strong suggestions. Add opens the same form as Edit. Edit fits one panel without scrolling. Works at 390 and by keyboard. No captions.

## What moves and what goes
The Recurring switch in the transaction panel, Not a bill on every bill, Add bill on a pending charge (it stays a bill when the posted row replaces it), Budget's Bills card, Bills still to pay, the calendar, projected cash flow, third paycheck, payday insights, stale subscriptions and the MCP plan all read this module. Then delete `recurring/`, `budget/bill-schedule.ts`, `budget/bill-match.ts`, `flows/paychecks.ts`, and the separate projections in `budget/third-paycheck.ts` and `insights/budget-paydays.ts`. A search test fails if a cadence is guessed anywhere else.

## Pull requests, in order
1. `core`: the module, with no callers. Turn the bill and paycheck `it.fails` cases on the `swarm/*` branches into normal tests here. Check each expected value against this spec first, and list any that disagree.
2. `store`: table, commands, routes, change log, MCP tools. After 1.
3. `screen`: the web screen on the routes. After 2. A draft with screenshots for the lead.
4. `figures`: move every caller, then delete the old code. After 1 and 2. Show each demo figure before and after in the PR, and explain every change.
5. `move`: carry existing decisions and streams over, once, safe to run twice. With 4.

Each is under about 500 lines where it can be, and each keeps main releasable.

## Done when
- The same unpaid bills and next paycheck show on Budget, the calendar, Cash flow, the Overview and through MCP, proven by one property test over generated households.
- Every rule above has a named test.
- An assistant can read, add, edit, confirm, end, delete and undo entries.
