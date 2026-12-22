# Bills come from the stored schedule

2026-12-21, owner, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 of `docs/specs/schedule.md`.

- Every confirmed bill and every strong suggestion due this month shows on the Bills card and counts in Bills left, whatever its category type or cadence.
- A quarterly or yearly bill counts in the month it is due and in no other month.
- Replaces: the 2026-12-15 Bills card rule in `../decisions.md`, which counted fixed categories only.
- A payment settles a bill by the schedule's rules. Replaces the older match of a charge within 25% of the amount and a week of the due date.
- Planned equals the sum of the section headers. A bill outside the fixed categories counts in Bills in the month it is due. Its category leaves that same money out of Planned and Spent for that month. Flexible spending leaves it out too.
- Spending never raises Planned. In a month with a budget, spending in a fixed category with no plan and no bill goes to Unplanned, where Planned is zero. It lowers Left.
- A month with no budget at all keeps its sections. Fixed categories stay under Fixed. Only the bill rule applies there.
- In a month with a budget, the Bills header holds only bills. Those are the stored entries due in the month, and a fixed category's plan line when it is larger than its bills.
- The Bills rows add up to the header. A plan above a category's bills gets its own row, named after the category, after the dated rows. It has no date and no status. It is not a bill, so Bills left, the calendar and search leave it out. Unplanned charges in that category fill it first. Editing it edits the category's plan line.
- A paid bill counts what was paid, in its row and in the header.
- Replaces: main added that spending to the Bills header and kept the category on the Bills card. The new rule wins.
