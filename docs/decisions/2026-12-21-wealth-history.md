# Wealth chart before account history

2026-12-21, owner, approved from a preview.

- Before the first date with per-account balances, the chart draws only the net worth line over a neutral gray area. No bands, no Other.
- From the first per-account date the bands are drawn as before. The net worth line is continuous across the start, and no band slopes up from zero.
- The legend and the labels at the right list only categories with a balance in the visible range. Imported totals never count as Other. A real Other account, such as a car or a home, still shows as Other.
- A range wholly before per-account history shows only net worth in the legend and labels.
- The tooltip and the table show net worth only for an early date, with an empty cell for the split, never $0.
- The net worth line, the headline and the change chip keep their values. Which days have a split and which categories show is computed in `packages/core` (`wealthTimeline`).
- Older lines on the Wealth chart, "Wealth stacks net worth by cash, investments and debt" and "No milestones", still hold.
