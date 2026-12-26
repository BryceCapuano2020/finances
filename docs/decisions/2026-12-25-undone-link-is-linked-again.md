# An undone link is linked again

The lead's default for a fault found on 2026-12-25. Not an owner answer.

An undone link or match is not redone from Activity or by an assistant. It is linked again.
No entry it wrote offers Undo or Redo, and a try answers "Link the bank again instead."

Redoing one entry alone brought the bank's accounts back beside the account they replaced,
and net worth counted the money twice.

This narrows one line in `docs/decisions.md`: "A Redo button on the undone entry reverses the undo."
Every other undone change keeps its Redo.

Known gap: when a link is undone on a later day, the bank accounts' daily balances from the days in
between do not come back by linking again. The change log still holds them. Undone the same day,
nothing is lost.
