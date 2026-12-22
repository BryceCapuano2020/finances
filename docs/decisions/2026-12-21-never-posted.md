# An imported pending charge that never posted

2026-12-21, lead's pick under the owner's "Go with your pick do not block yourself" and "Match monarch when in doubt".

- An imported pending charge stops counting when its account has a live bank feed, the feed reaches back to the charge's date and at least 4 days past it and no bank row pairs with it.
- Nothing stored changes. The row stays in the list, muted, with the tag "Never posted".
- If the owner includes, splits or links it by hand, it counts.
- Replaces, for imported pending rows only: "A pending charge is dropped only for its own posted row" and "An imported row with no bank partner stays" in `../decisions.md`.
