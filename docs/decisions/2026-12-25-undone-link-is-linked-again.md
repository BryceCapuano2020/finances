# An undone link is linked again

The lead's default for a fault found on 2026-12-25. Not an owner answer.

An undone link or match is not redone from Activity or by an assistant. It is linked again.
No entry it wrote offers Undo or Redo, and a try answers "Link the bank again instead."

Redoing one entry alone brought the bank's accounts back beside the account they replaced,
and net worth counted the money twice.

This narrows one line in `docs/decisions.md`: "A Redo button on the undone entry reverses the undo."
Every other undone change keeps its Redo.

Linking again puts back the daily balances the bank accounts had gathered before the Undo (#1485).
The old account then closes on the day it first closed, so no day counts twice.
