# Bills come from the stored schedule

2026-12-21, owner, asked whether a quarterly bill due this month counts: "well yes, if its that quarty". PR 4 of `docs/specs/schedule.md`.

- Every confirmed bill and every strong suggestion due this month shows on the Bills card and counts in Bills left, whatever its category type or cadence.
- A quarterly or yearly bill counts in the month it is due and in no other month.
- Replaces: the 2026-12-15 Bills card rule in `../decisions.md`, which counted fixed categories only.
- A payment settles a bill by the schedule's rules. Replaces the older match of a charge within 25% of the amount and a week of the due date.
- Planned equals the sum of the section headers. A bill outside the fixed categories counts in Bills in the month it is due. Its category leaves that same money out of Planned and Spent for that month. Flexible spending leaves it out too.
