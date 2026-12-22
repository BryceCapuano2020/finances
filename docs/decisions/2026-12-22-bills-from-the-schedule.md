# Bills come from the stored schedule

2026-12-21, owner, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 of `docs/specs/schedule.md`.

- Every confirmed bill and every strong suggestion due this month shows on the Bills card and counts in Bills left, whatever its category type or cadence.
- A quarterly or yearly bill counts in the month it is due and in no other month.
- Replaces: the 2026-12-15 Bills card rule in `../decisions.md`, which counted fixed categories only.
- A payment settles a bill by the schedule's rules. Replaces the older match of a charge within 25% of the amount and a week of the due date.
- No payment changes Planned, up or down, in any section or in total. A bill plans its expected amount, or its category's plan line where that is larger.
- A bill outside the fixed categories counts in Bills in the month it is due. Its category gives up the expected amount from its plan, down to zero.
- The Bills rows always add up to the header, and paid is always part of it. A paid bill's row shows what was paid.
- Paid under, the difference goes to one more row named after the category, after the dated rows. A plan above the bills goes there too. It has no date and no status. It is not a bill, so Bills left, the calendar and search leave it out. Unplanned charges in a fixed category fill it first. In a fixed category, it can be edited as below.
- Paid over, the row and the header show what was paid. The header is then larger than what is planned for bills by the overspent amount, and Planned stays. Food is planned at $500 and a $100 power bill at $100. Paid $90, Planned is $600, Left is $510 and Bills reads $100. Paid $120, Planned is $600, Left is $480 and Bills reads $120. This is the only case where Planned and the headers differ.
- Overspending in one bill first uses up the extra row of its own category, never another's.
- Spending never raises Planned. In a month with a budget, spending in a fixed category with no plan and no bill goes to Unplanned, where Planned is zero. It lowers Left.
- A month with no budget at all keeps its sections. Fixed categories stay under Fixed. Only the bill rule applies there.
- Replaces: main added that spending to the Bills header and kept the category on the Bills card. The new rule wins.

Editing on the Budget:

- Every editable amount opens with the number the row shows. After saving, the row shows the number typed.
- The rest row and a section row store what was typed plus what the category's bills count this month. A plan line stays the whole amount, on screen and in the MCP tools. `get_plan` reports it as `plan_line_cents`.
- A paid bill's amount is what was paid and is plain text. So is a part paid bill, and a row for more than one charge in the month.
- An unpaid bill's amount edits the bill, in Fixed or outside it. Zero or empty is refused and the old amount stays. Two bills in one category and a hand mark with no schedule entry are plain text.
- Clearing a section row or the rest row clears what that row adds. A paid bill's amount never changes from an edit elsewhere.
- A bill paid under its estimate leaves money saved in the rest row, and Planned can't go below the estimate. That rest row is plain text until the next month.
- A bill outside the fixed categories that is paid over takes the extra out of its section while there is room, as in Fixed. Plan $300, bill $100, paid $120: the section shows $180, Bills $120, nothing is overspent.
- Tab and Enter skip the plain text.

Late and early payments:

- Spent follows the charge's date, so no payment counts in two months' Spent. A bill's paid state follows its due date.
- A charge that pays another month's bill, late or early, adds a row for that bill to the month of the charge, with the bill's date. A bill outside the fixed categories takes the charge out of its section.
- Both months show the bill's own state. A part payment leaves the bill unpaid in both.
- That row adds to the Bills header and leaves Planned alone. It is never counted as still owed there.
- A missed date is no longer owed once a later date is paid. Its month keeps the row, the amount and its place in Planned, as Unpaid. It is not late, not in Bills left and not due on the calendar.
