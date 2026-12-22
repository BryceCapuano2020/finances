# Overview strip

2026-12-21, owner, approved from a preview.

The owner on the old strip: "This is too cluttered. net worth should only be in net worth. Plan left is confusing, as is bills left". This replaces every earlier line about the Overview strip: the Plan left, Bills left, Days left, Net worth, To review and compare chip figures.

- In the month view the strip holds two blocks and the Customize control, nothing else.
- Flexible spending: spent at 17 px, 600, then `of $X` (the flexible plan) in regular weight and muted. Under it a thin bar with a tick at how far through the month today is, then a small muted line: `$X to spend` or `$X over` on the left, `N days to go` on the right. A past month has no tick and no days. With no flexible plan it is only the spent figure.
- Bills still to pay: the figure and `Next: <bill>, <Mon D>` (left out with no known due date). With no unpaid bills the block is hidden. The figure is the Bills card total core already has.
- Customize is an icon button at the right named Customize, with a tooltip. The Against view it offers still works. The compare chip is gone from the strip: the chart and its tooltip show spent against the average.
- Net worth shows only on Wealth. To review is no longer in the strip. Review keeps its dot in the sidebar and the tab bar.
- Day, Week and Year show the spent figure and Customize only. A past month shows spent, plan, bar and the final left, with no bills. An upcoming month shows spent, plan and bar, with no tick or days, and the Bills block.
- Replaces the strip part of "Dashboard v2", the compare chip in "The year strip picks the period" and the chip in "Spending hero" in `../decisions.md`.
