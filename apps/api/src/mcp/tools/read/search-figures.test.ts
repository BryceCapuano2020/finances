import { expect, it } from "vitest";
import { household, months, tx } from "../../../../test/household.ts";

const TODAY = "2026-09-20";

const dinners = () =>
  household(TODAY, {
    transactions: [
      tx("2026-09-02", -18_000, "dining", {
        id: "split",
        merchant: "Corner Market",
        splits: [
          { categoryId: "dining", amountCents: -10_000 },
          { categoryId: "groceries", amountCents: -8_000 },
        ],
      }),
      tx("2026-09-03", -90_000, "dining", { id: "hidden", countAsSpending: false }),
      ...months("2026-07", 3).map((m) =>
        tx(`${m}-01`, -1_000, "groceries", { merchant: "Corner Market" }),
      ),
    ],
  });

it("flags split and excluded rows without being asked for detail", async () => {
  const { db, ask } = await dinners();
  await db
    .prepare("INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('split', ?)")
    .bind(
      JSON.stringify([
        { categoryId: "dining", amountCents: -10_000 },
        { categoryId: "groceries", amountCents: -8_000 },
      ]),
    )
    .run();
  const { rows } = await ask("search_transactions", { ids: ["split", "hidden"] });
  expect(rows[0].splits).toHaveLength(2);
  expect(rows[1].count_as_spending).toBe(false);
});

it("totals the whole filtered search, not the page", async () => {
  const { ask } = await dinners();
  // $180 split plus three $10 charges at one merchant.
  const merchant = await ask("search_transactions", { text: "Corner Market", limit: 1 });
  expect(merchant.spent_total_cents).toBe(21_000);
  // Only the dining lines, and the excluded charge adds nothing.
  const dining = await ask("search_transactions", { category: ["dining"] });
  expect(dining.spent_total_cents).toBe(10_000);
});

it("says which rows are linked, whatever day they are dated", async () => {
  const { ask, db } = await household(TODAY, {
    transactions: [
      tx("2026-09-02", -12_000, "dining", { id: "dinner" }),
      tx("2026-09-04", 6_000, null, { id: "back", merchant: "Venmo Pat" }),
    ],
  });
  await db
    .prepare(
      "INSERT INTO payback_links (id, charge_id, payback_id, confirmed, dismissed) VALUES ('p1','dinner','back',1,0)",
    )
    .run();
  const found = await ask("search_transactions", { ids: ["dinner"] });
  expect(found.rows[0].links).toEqual({ paid_back_by: ["back"] });
  expect(found.spent_total_cents).toBe(6_000);
});
