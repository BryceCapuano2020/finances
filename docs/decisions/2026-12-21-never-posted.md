# An imported pending charge or refund that never posted

2026-12-21, lead's pick under the owner's "Go with your pick do not block yourself" and "Match monarch when in doubt".

- An imported pending charge or refund stops counting when its account has a live bank feed, the feed reaches back to its date and at least 4 days past it and no bank row pairs with it.
- A pending deposit filed as income is left as it is.
- A bank row that already took an imported row in a merge pairs with no other.
- A posted imported row takes its bank row before a pending one does, so the duplicates list and this rule pick the same row.
- Nothing stored changes. The row stays in the list, muted, with the tag "Never posted".
- One transaction shows the same figure everywhere. No figure counts the row, the merchant page included. The list, panel, search and merchant page tag it, and rows the server pages in carry the same tag.
- The panel offers no "Add bill" on it. Such a row never pays or makes a bill.
- If the owner includes, splits or links it by hand, it counts.
- Replaces, for imported pending rows only: "A pending charge is dropped only for its own posted row" and "An imported row with no bank partner stays" in `../decisions.md`.
- 2026-12-22, the owner approved the quiet "Never posted" tag as pictured.
