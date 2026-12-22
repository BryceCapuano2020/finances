# Bills come from the stored schedule

2026-12-21, owner, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 of `docs/specs/schedule.md`.

- Every confirmed bill and every strong suggestion due this month shows on the Bills card and counts in Bills left, whatever its category type or cadence.
- A quarterly or yearly bill counts in the month it is due and in no other month.
- Replaces: the 2026-12-15 Bills card rule in `../decisions.md`, which counted fixed categories only.
- A payment settles a bill by the schedule's rules. Replaces the older match of a charge within 25% of the amount and a week of the due date.
- No payment changes Planned, up or down, in any section or in total. A bill plans its expected amount, or its category's plan line where that is larger.
- A bill outside the fixed categories counts in Bills in the month it is due. Its category gives up the expected amount from its plan, down to zero.
- The Bills rows always add up to the header, and paid is always part of it. A paid bill's row shows what was paid.
- Paid under, the difference goes to one more row named after the category, after the dated rows. A plan above the bills goes there too. It has no date and no status. It is not a bill, so Bills left, the calendar and search leave it out. Unplanned charges in a fixed category fill it first. In a fixed category, editing it edits the plan line.
- Paid over, the row and the header show what was paid. The header is then larger than what is planned for bills by the overspent amount, and Planned stays. Food is planned at $500 and a $100 power bill at $100. Paid $90, Planned is $600, Left is $510 and Bills reads $100. Paid $120, Planned is $600, Left is $480 and Bills reads $120. This is the only case where Planned and the headers differ.
- Overspending in one bill first uses up the extra row of its own category, never another's.
- Spending never raises Planned. In a month with a budget, spending in a fixed category with no plan and no bill goes to Unplanned, where Planned is zero. It lowers Left.
- A month with no budget at all keeps its sections. Fixed categories stay under Fixed. Only the bill rule applies there.
- Replaces: main added that spending to the Bills header and kept the category on the Bills card. The new rule wins.
