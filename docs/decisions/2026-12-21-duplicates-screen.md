# Duplicates screen

2026-12-21, lead, on issue #949.

- Duplicates sits under Settings, Connections and shows only when there are any.
- A merge removes imported rows only and keeps the bank row. A charge the bank sent twice is deleted by hand.
- Pairs share an exact amount, at most 4 days apart, one to one. The bank row and the imported row sit inside the days both sources cover.
- On the import side only Monarch rows and statement import ranges set the covered days.
- A pair with a row added by hand is not sure and never preselected.
- A bank copy dated up to 4 days after the import's last day is not sure and never preselected.
- Sure pairs start selected. Tied pairs are listed apart under Not sure and never preselected.
- A bank row that already took one imported row takes no other. A second imported row of that amount stays. The removed row's record keeps the bank row id and its date.
- A pending bank row waits until it posts.
- The count and total at the top cover the ticked rows. The entry on Connections covers the sure pairs.
- Each account has one checkbox for its sure rows. Not sure rows are ticked one by one.
- One merge takes at most 500 pairs. The rest stay listed.
