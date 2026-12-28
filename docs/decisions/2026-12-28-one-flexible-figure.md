# One flexible figure

2026-12-28, lead. The owner saw Overview and Budget differ by $1 and asked for the fix. Pull request #1523.

- In whole dollars, flexible spending for a month is the figure Budget shows: the sum of its rounded rows. Overview, Review and the iPhone show the same figure, for the current month and for past months.
- Figures taken from it follow: left to spend, projected, and the difference against the average month or another month. They can move by a few dollars against the exact cents.
- A hidden expense category that isn't fixed, and isn't turned off in the budget, counts as flexible on every screen, as it did on Budget. Before, Overview's chart and averages left out the non-monthly ones. This is the only case where exact cents change.
- The year's month bars keep their own rounding, so they add up to the year. A past month's bar can differ from that month's figure by a few dollars.
- Replaces: Overview and Review rounded the exact total by themselves.
