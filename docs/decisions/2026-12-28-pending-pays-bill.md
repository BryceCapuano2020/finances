# A pending charge pays its bill

2026-12-28, lead.

- A pending charge pays its bill as a posted one does, by the same matching rules. The bill is unpaid again if the charge disappears, and stays paid once when it posts.
- A pending row never pays beside its own posted row.
- An imported pending row pays no bill, since it may never post.
- A pending deposit pays no paycheck. It is not income yet, so the paycheck stays expected.
- The schedule learns from posted rows only: suggestions, offered changes and where a new entry starts counting.
- A bill a pending charge is paying is not called quiet, and is not offered to be ended.
- Example: a $40 bill due on the 27th with a $40 pending charge. It reads Paid, and the $40 counts once.
