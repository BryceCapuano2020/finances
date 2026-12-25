import { describe, expect, it } from "vitest";
import { categoryPace } from "../budget/category-view.ts";
import { ledger } from "../budget/fixtures.ts";
import type { Transaction, TransactionQuery } from "../domain.ts";
import { account, category, tx } from "../insights/testkit.ts";
import { merchantSpentCents } from "../merchant/stats.ts";
import { personSummary } from "../person/stats.ts";
import { filterTransactions } from "./list-filter.ts";
import { listTotal } from "./list-total.ts";

const TODAY = "2026-12-15";

const row = (id: string, merchant: string, cents: number, extra: Partial<Transaction> = {}) =>
  tx({ id, merchant, date: "2026-12-05", amountCents: cents, categoryId: "food", ...extra });

const venmo = (id: string, cents: number) =>
  row(id, "Venmo", cents, { rawDescription: "VENMO PAYMENT Riley Example" });

const books = ledger({
  asOf: TODAY,
  accounts: [account({ id: "a1" })],
  categories: [category({ id: "food", name: "Food" }), category({ id: "home", name: "Home" })],
  transactions: [
    row("a", "Corner Market", -4_137),
    row("b", "Corner Market", -2_462),
    row("back", "Corner Market", 519),
    row("off", "Corner Market", -700, { countAsSpending: false }),
    row("wait", "Corner Market", -1_254, { pending: true, date: "2026-12-04" }),
    row("posted", "Corner Market", -1_254),
    row("split", "Big Store", -9_090, {
      splits: [
        { categoryId: "food", amountCents: -6_050 },
        { categoryId: "home", amountCents: -3_040 },
      ],
    }),
    row("other", "Hardware", -1_111, {
      categoryId: "home",
      splits: [
        { categoryId: "home", amountCents: -808 },
        { categoryId: "food", amountCents: -303 },
      ],
    }),
    venmo("v1", -2_345),
    venmo("v2", 1_005),
  ],
});

const filtered = (query: TransactionQuery) => ({
  rows: filterTransactions(books.transactions, query, books.categories),
  scope: { categoryIds: query.categoryIds, direction: query.direction },
});

const total = (query: TransactionQuery) => {
  const { rows, scope } = filtered(query);
  return listTotal(books, rows, scope, { whole: false });
};

const month = { from: "2026-12-01", to: "2026-12-31" };

describe("a filtered list against the pages", () => {
  it.each(["food", "home"])("gives the %s category page its figure", (id) => {
    expect(total({ ...month, categoryIds: [id] })).toEqual({
      label: "spent",
      cents: categoryPace(books, id, "2026-12", TODAY).spentCents,
    });
  });

  it.each(["Corner Market", "Big Store"])("gives the %s merchant page its figure", (name) => {
    expect(total({ ...month, text: name })).toEqual({
      label: "spent",
      cents: merchantSpentCents(books, name, TODAY),
    });
  });

  it("gives the person page its money out and money in", () => {
    const page = personSummary(books, "Riley Example", TODAY);
    const query = { from: "2026-01-01", to: TODAY, text: "Riley Example" };
    expect(total({ ...query, direction: "in" })).toEqual({
      label: "received",
      cents: -page.inCents,
    });
    expect(total({ ...query, direction: "out" })).toEqual({
      label: "spent",
      cents: page.outCents,
    });
    expect(total(query)).toEqual({ label: "spent", cents: page.netCents });
  });
});
