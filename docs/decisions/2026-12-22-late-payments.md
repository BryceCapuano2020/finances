# Late payments

2026-12-22, lead. Pull request #1067.

- A bill or subscription payment pays the entry's oldest unpaid past date first, when that date is less than one full cycle before the payment.
- A payment within 7 days of a due date pays that date, the seventh day included. A payment on Nov 26 for a bill due Dec 3 pays December. One on Nov 25 pays an unpaid November.
- For cadences under two weeks it is half the cycle, rounded down, and that last day is included too.
- Exactly halfway between two dates pays the earlier one when it is unpaid. For every 2 weeks that is day seven: pay on Nov 10 settles an unpaid Nov 3, not Nov 17.
- Only a date that was owed counts as unpaid: on or after the first date of the entry, or after its first payment. Lead's pick, not the owner's: a new entry with no matching payment and a first date more than one full cycle back is owed from the day it was added, not from its first date. See `2026-12-22-new-entry-old-date.md`.
- A payment pays one date.

## Pay

2026-12-22, lead. Issue #1068. This replaces "Paychecks keep the nearest date".

- A deposit from the entry's own payer within 25 percent of the expected pay follows the rules above. A monthly pay on the 27th for the 3rd pays the next 3rd. One on the 25th pays an unpaid past 3rd.
- A second regular deposit in one pay period is pay plus extra. It does not pay the next date early, beyond a 3 day shift.
- A deposit further off, such as a bonus, keeps the old rule. It settles nothing before a pay date and never moves the next one.
