# The total of a long search may come after the rows

2026-12-26, waiting for the owner's answer. Not decided until then. Issue #1507.

- The total of a long search may appear a moment after the rows.
- A long search is one the screen has not loaded whole. Its total takes one trip to the server, which the screen waits on. A shorter list is added up from its rows at once.
- The speed test holds the rows to the limit they had. It gives the total its own ceiling: one trip to the server plus that same ceiling. The total is asked once for each key.
