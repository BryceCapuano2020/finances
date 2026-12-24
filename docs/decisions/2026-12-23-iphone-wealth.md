# The iPhone's Wealth page

2026-12-23, owner, from previews.

- "Wealth page too cluttered". Each amount shows once, with a list's total beside its title. The table, earlier balances and hidden accounts are in the "..." menu. Performance has its own page. An account row shows its age only when it is stale.
- "On drag should still get breakdown still make it look nice". While a finger is on the chart, the line above it shows that day's net worth, cash, investments and debt.
- "Should be like 30.2k or something, round with units when appropriate". Amounts shown during a drag are short, such as $30.2K. Every other amount stays exact, and so do the amounts VoiceOver reads.
- The short form is computed in `packages/core` (`shortNumber`). Web keeps its page and its exact tooltips.
