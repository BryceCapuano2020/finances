# Duplicates screen

2026-12-21, lead, on issue #949.

- Duplicates sits under Settings, Connections and shows only when there are any.
- A merge removes imported rows only and keeps the bank row. A charge the bank sent twice is deleted by hand.
- Pairs come from days both sources cover on the account, at most 4 days apart, exact amount, one to one.
- Sure pairs start selected. Tied pairs are listed apart and never preselected.
- A bank row that already took one imported row takes no other. A second imported row of that amount stays. The removed row's record keeps the bank row id and its date.
- A pending bank row waits until it posts.
- The count and total at the top cover the sure pairs.
- One merge takes at most 500 pairs. The rest stay listed.
