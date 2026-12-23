# A new entry with an old first date

2026-12-22, lead's pick, not the owner's. Pull requests #1129 and #1165.

- A new bill, paycheck or subscription with no matching payment, and a first date more than one full cycle back, is owed from the day it was added. Its next due date is the first one owed.
- The first date is stored as typed and sets the rhythm. The day it counts from is stored next to it.
- Ended right after adding, it ends that day.
- One missed date within the last cycle still shows Late.
- An entry that exists, has any payment, or is added already ended counts from its first date.
- The choice is made once, when the entry is added.

Defaults, also the lead's pick:

- Editing the first date keeps the counts-from day only while it is after the new first date. Otherwise it is dropped.
- Before that day, a fully paid date still shows as history. A short charge does not leave the date part paid.
- Only adding sets the day. An edit or an assistant cannot.
