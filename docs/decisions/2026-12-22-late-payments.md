# Late payments

2026-12-22, lead. Pull request #1067.

- A bill or subscription payment pays the entry's oldest unpaid past date first, when that date is less than one full cycle before the payment.
- A payment within 7 days of a due date pays that date, the seventh day included. A payment on Nov 26 for a bill due Dec 3 pays December. One on Nov 25 pays an unpaid November.
- For cadences under two weeks it is half the cycle, rounded down, and that last day is included too.
- Only a date that was owed counts as unpaid: on or after the first date of the entry, or after its first payment.
- A payment pays one date. Paychecks keep the nearest date, so a bonus or early pay does not move.
