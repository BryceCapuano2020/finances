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
- A payment goes to the nearest unpaid due date from 20 days before to 20 days after, for monthly or longer cadences, and half a cycle for shorter ones. Rent sent on the 30th pays the 1st. One rent payment never pays two months.
- Two entries that share a payee split the payments by amount first, then by date.
- Parts add up. Two halves pay a bill, and one half is `part-paid`. A roommate's payback does not make a paid bill unpaid: settling uses the full charge, and spending uses the net.
- `amountVaries` accepts any amount from that payee. Otherwise an amount within 25 percent settles it.
- For bills and subscriptions, an amount further off still settles the due date when no other entry shares the payee, and a price change is suggested as an edit. This does not apply to a payee that also charges for other things, meaning one with a payment in the last 3 cycles that settled no due date. There, a $60 order never pays a $15 membership. A larger payment is `paid`. A smaller one is `part-paid`. A bill never shows Late when money went out for it.
- A payment exactly halfway between two due dates pays the earlier unpaid one.
- `amountCents` carries the sign of its transactions. `expectedCents` and `paidCents` are sizes, never negative.
- A paycheck expects the regular amount. A deposit more than 25 percent off never settles it, unless `amountVaries`. A bonus or correction from the same payer on any day never moves, cancels or replaces the next one. Several deposits on one pay date are one paycheck.
- A paycheck due today that has not posted stays expected for 3 days.
- A pay or due date on a weekend or bank holiday may arrive up to 3 days either side. This widens matching only. It does not delay Late.
- A missed date counts as late only while no later date of the same entry has been paid. Rent missed in March clears once April is paid. Two unpaid months in a row still show the older one. This holds for the status, `next_due`, Bills still to pay and the count of missed dates.
- Late starts the day after the due date with nothing paid, weekends included (decision 2026-12-20). A late payment then turns it `paid`. An entry with 3 missed dates in a row suggests that it ended. It never ends by itself.

## Figures
- Every confirmed bill, and every strong suggestion, due this month shows on the Bills card and counts in Bills still to pay, whatever its category type or cadence. This follows the 2026-12-17 decision on confirmed streams and replaces the fixed-only rule of 2026-12-15. A quarterly or yearly bill counts in the month it is due and in no other month. The owner confirmed this on 2026-12-21, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 logs it in its own file under `docs/decisions/` as a change to the 2026-12-15 Bills card rule, with those words. Until PR 4 the old rule stands.
- Paid in the Bills header counts each bill up to its expected amount, so paid is a part of the total (2026-12-20). The row and Spent still show the full charge.
- `figures.ts` owns these sums.

## Suggestions
- From the last 13 months of counted transactions: at least 3 payments for monthly or shorter, 2 for quarterly or longer, on a steady cadence. Quarterly and yearly are found.
- Strong means steady amounts, or a known bill or income category, and the last payment within 1.5 cycles.
- Never suggest what the owner dismissed, ended or already has under another payee name. Offer a new name as an edit to the existing entry.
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

Sync, after transactions are stored: insert new suggestions, refresh or remove rows still `suggested`, and touch nothing `confirmed` or `dismissed`. Its writes are logged as sync and are not undoable, like other sync writes.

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
- `Decision`: `{ id, decision: "confirm" | "dismiss" | "end", endsOn? }`. `endsOn` is allowed only with `end` and defaults to the later of today and the first date.
- Creating or editing an entry makes it `confirmed`. Confirming an ended entry clears `endsOn`. Delete works on any state. Deleting a suggestion lets sync suggest it again, and dismissing it does not.
- One call is one change with one undo. If any item is invalid or unknown, nothing is written. At most 100 items.
- Adding an entry removes any suggestion of the same kind that shares a normalized payee, in the same change. Undo brings the suggestion back. So nothing counts twice between syncs.
- Undoing a delete after sync has suggested the same id again is refused as `stale`.
- `endsOn` before `anchor` answers 400.
- Bad input answers 400 with a message naming the field. An unknown id answers 404.

MCP tools, snake_case, through `commandTool` with the usual dry run, `expected` and change id:
- `get_schedule`: `kind?`, `state?`, `from?`, `to?`. Returns `entries` (every field, `next_due` (the oldest unpaid date marked `late` when there is one, otherwise the next date), `status`, `yearly_cents`, `suggested`), `edits`, and `before_next_paycheck` (`paycheck`, `unpaid`, `total_cents`). Entries tied to an account the connection may not read are left out.
- `save_schedule_entry`: `entries`, each with the `EntryInput` fields plus an optional `id` to edit. Categories and accounts by name or id, as in `save_rule`.
- `decide_schedule_entry`: `decisions`, as above.
- `delete_schedule_entry`: `ids`. Marked destructive.
- Writes need `ledger:write`. An entry tied to an account the connection may not change is refused with `account_not_allowed`.
- A `schedule:` change belongs to its entry's account, both before and after the change, even when only one field changed. `list_changes`, session and group undo and single undo all follow it, so a connection never reads or undoes an edit to an entry in an account it may not use. The account rules from #971 read only the logged row, so for `schedule:` rows the store looks the entry up, or the last logged whole row when it was deleted. A limited connection still sees and can undo its own one-field edits. An entry with no account is open to every connection.
- `yearly_cents` carries the sign of `amount_cents`.

`setBill` and `decide` keep their routes and tools until PR 4, unchanged, on the old tables. PR 5 carries over anything decided there in the meantime.

### Dismissing a proposed edit
An entry stores the edits the owner turned down, in `dismissed_edits_json`, migration `0120`: `{ reason, value }`, where `value` is the `amountCents`, the `endsOn` or the normalized `payee`. `proposeEdits` leaves out an edit with the same reason and value. A different new price, a later end or another name is still offered.
- `Decision` gains `{ id, decision: "dismiss-edit", reason, value }`, on the route and in `decide_schedule_entry` with snake_case names. It changes nothing else on the entry and does not confirm a suggestion.
- One Undo brings the edit back. Accepting an edit goes through the same routes as before, and accepting a new name sends all `payees`, old ones included.
- `edits` in `get_schedule` and `GET /schedule` never list a dismissed one.

### Merges follow the schedule
Merging two accounts or two categories moves `accountId` and `categoryId` on schedule entries, in the same change and the same Undo as the merge. A limited connection still can't move an entry of a hidden account.

## The screen
`Bills and paychecks`, opened from Budget's Bills card and from the command palette. Three groups: Paychecks, Bills, Subscriptions. Each row: logo, name, how often, amount, next date, status, and Confirm or Edit. Suggested rows come first. A row with a problem says so in a few words, such as `No charge since Nov 3`. Confirm all works on the strong suggestions. Add opens the same form as Edit. Edit fits one panel without scrolling. Works at 390 and by keyboard. No captions.

## What moves and what goes
The Recurring switch in the transaction panel, Not a bill on every bill, Add bill on a pending charge (it stays a bill when the posted row replaces it), Budget's Bills card, Bills still to pay, the calendar, projected cash flow, third paycheck, payday insights, stale subscriptions and the MCP plan all read this module. Then delete `recurring/`, `budget/bill-schedule.ts`, `budget/bill-match.ts`, `flows/paychecks.ts`, and the separate projections in `budget/third-paycheck.ts` and `insights/budget-paydays.ts`. A search test fails if a cadence is guessed anywhere else.

## Rules for PR 4 and PR 5
- The schedule arrives in core as `snapshot.schedule: ScheduleEntry[]`. `snapshot.recurring` stays for one release and no figure reads it.
- What is owed is the entry's amount, not the category's plan. Bills still to pay, the calendar, projected cash flow and the Bills card use it. The budget plan stays the plan, as in Monarch.
- Editing an amount on the Bills card writes the entry. When the category's plan for the month equals the sum of its entries before the edit, the same change moves the plan for that month and later too, so the two stay in step. A plan the owner set apart from the bills stays as it is. One Undo covers both.
- A category with bills but no plan line plans the sum of its entries due that month.
- Settling replaces the old 25 percent and 7 day match for bills. No owner decision set those limits. The decision file says so.
- PR 5 merges before PR 4, and both ship in the same deploy. Otherwise confirmed bills fall back to suggestions and rejected ones return.
- PR 5 writes only `schedule_entries` and is safe to run twice. It updates an entry it carried earlier only when a newer decision in the old app asks for it. It runs in the Worker, not in a migration, because the cadence and payee rules live in core. It runs once, before the first read of the schedule and before the first sync after the deploy, whichever comes first. It records the newest `decided_at` it carried, not just that it ran, and each later start carries only newer decisions. So a decision made in the old app after a rollback is not lost. When the owner has since edited, decided or deleted the entry in the new app, the later of the two wins. Two requests at the same moment move the rows once. If it fails, the read answers from the old decisions and it tries again on the next request, so the Bills card is never empty because of it. Tests cover each of these.
- PR 4 lists every demo figure and every recorded hidden figure that moves, before and after, with the reason.

## Pull requests, in order
1. `core`: the module, with no callers. Turn the bill and paycheck `it.fails` cases on the `swarm/*` branches into normal tests here. Check each expected value against this spec first, and list any that disagree.
2. `store`: table, commands, routes, change log, MCP tools. After 1.
3. `screen`: the web screen on the routes. After 2. A draft with screenshots for the lead.
4. `figures`: move every caller, then delete the old code. After 1 and 2. Show each demo figure before and after in the PR, and explain every change.
5. `move`: carry existing decisions and streams over, once, safe to run twice. Lands before 4, in the same deploy.

Each is under about 500 lines where it can be, and each keeps main releasable.

## Done when
- The same unpaid bills and next paycheck show on Budget, the calendar, Cash flow, the Overview and through MCP, proven by one property test over generated households.
- Every rule above has a named test.
- An assistant can read, add, edit, confirm, end, delete and undo entries.
