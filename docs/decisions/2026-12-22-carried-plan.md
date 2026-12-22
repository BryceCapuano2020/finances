# A month without a plan shows the earlier plan

2026-12-22, from the owner's figure rules in `2026-12-21-figure-rules.md`, matching Monarch.

- A month with no plan lines of its own shows the plan of the latest month before it that has lines, past months included.
- Months before the first planned month stay without a budget.
- A plan written to a month before the first planned month becomes the first plan. Later months without lines follow it.
- Copy last month is gone from the Plan screen, since a month already shows the earlier plan. This replaces that part of the empty month line in `decisions.md`. `set_plan` keeps `copy_last_month`.
- The plan is derived when read. Reading never writes.
- Before such a month is changed, the amounts it shows are written down as its own lines, in the same atomic write. Nothing visible changes, and this is not part of the change or its log.
- Before a month changes, each started month that follows it is written down the same way. Undo and redo do both of these too.
- The change is then an ordinary change. It logs only lines whose amount changed, and undo takes back only those.
- After undoing a first edit, the month shows the same amounts as before but keeps its own plan. It no longer follows a later change to the earlier month. This is given up on purpose.
- A refused change or undo writes nothing down.
- A copy or an amount that changes nothing is no change, and the month goes on following.
- The shown amounts are written down only if the month still has no line at that moment, so writes sent together keep each other's edits.
- Removing the last line stores it as zero, so the earlier plan does not come back.
- Months that have not started follow the newest plan.
- Merging a category renames its lines in every month, and writes nothing extra.
