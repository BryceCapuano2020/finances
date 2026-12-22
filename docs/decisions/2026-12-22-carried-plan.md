# A month without a plan shows the earlier plan

2026-12-22, from the owner's figure rules in `2026-12-21-figure-rules.md`, matching Monarch.

- A month with no plan lines of its own shows the plan of the latest month before it that has lines, past months included.
- Months before the first planned month stay without a budget.
- A plan written to a month before the first planned month becomes the first plan. Later months without lines follow it.
- Copy last month is gone from the Plan screen, since a month already shows the earlier plan. This replaces that part of the empty month line in `decisions.md`. `set_plan` keeps `copy_last_month`.
- The plan is derived when read. Reading never writes.
- The first edit of such a month writes its whole plan and the edit as one change, with one undo.
- Removing the last line stores it as zero, so the earlier plan does not come back.
- A change to a month that a started month follows first writes that following month down as it was shown, in the same change. Undo takes both back.
- Undoing a change keeps what the other started months showed.
- Months that have not started follow the newest plan.
- Merging a category renames its lines in every month, and writes nothing extra.
