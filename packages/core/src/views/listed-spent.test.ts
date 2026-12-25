import fc from "fast-check";
import { expect, test } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { categoryGroupsView } from "./category-groups.ts";
import { listedSpentCents } from "./spending.ts";

const snapshot = demoSnapshot();
const month = snapshot.transactions.filter((t) => t.date.startsWith(DEMO_TODAY.slice(0, 7)));
const exact = { whole: false };

test("totals any set of rows as the category headings on Transactions do", () => {
  fc.assert(
    fc.property(fc.subarray(month), (rows) => {
      const spending = categoryGroupsView(snapshot, rows, exact).filter(
        (g) => g.section === "spending" || g.section === "uncategorized",
      );
      for (const group of spending)
        if (group.categoryId)
          expect(listedSpentCents(snapshot, rows, [group.categoryId])).toBe(group.cents);
      expect(listedSpentCents(snapshot, rows)).toBe(spending.reduce((sum, g) => sum + g.cents, 0));
    }),
    { numRuns: 30 },
  );
});

test("an empty category list is no category filter", () => {
  expect(listedSpentCents(snapshot, month, [])).toBe(listedSpentCents(snapshot, month));
});
