import { describe, expect, it } from "vitest";
import { categoryMonthly } from "../budget/category-view.ts";
import { monthEnd, monthOf } from "../dates.ts";
import type { Category, Snapshot, Transaction } from "../domain.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { countedSpentCents } from "../views/spending.ts";
import { sourceMerchantOf } from "./source.ts";
import {
  merchantAverageCents,
  merchantMonthly,
  merchantRows,
  merchantSpentCents,
  merchantTopCategoryId,
  merchantVersusUsual,
  merchantWeekday,
} from "./stats.ts";

const SHOP = "Corner Shop";
const TODAY = "2030-06-20";

const category = (id: string, kind: Category["kind"] = "expense"): Category => ({
  id,
  name: id,
  group: "Living",
  kind,
  variability: "flexible",
  rollover: false,
  emoji: "",
  disabled: false,
});

const tx = (
  id: string,
  date: string,
  amountCents: number,
  over: Partial<Transaction> = {},
): Transaction => ({
  id,
  accountId: "a",
  date,
  amountCents,
  merchant: SHOP,
  rawDescription: "",
  categoryId: "food",
  notes: "",
  pending: false,
  reviewed: true,
  ...over,
});

const household = (transactions: Transaction[], over: Partial<Snapshot> = {}): Snapshot => ({
  asOf: TODAY,
  accounts: [],
  categories: [category("food"), category("home"), category("move", "transfer")],
  transactions,
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  ...over,
});

const figures = (snapshot: Snapshot) => ({
  month: merchantSpentCents(snapshot, SHOP, TODAY),
  average: merchantAverageCents(snapshot, SHOP, TODAY),
  months: merchantMonthly(snapshot, SHOP, TODAY).reduce((sum, m) => sum + m.cents, 0),
  weekdays: merchantWeekday(snapshot, SHOP, TODAY).reduce((sum, d) => sum + d.cents, 0),
});

describe("the merchant page counts the rows Spending counts", () => {
  it("leaves an excluded row out of three", () => {
    const rows = ["2030-05", "2030-06"].flatMap((m) => [
      tx(`${m}-1`, `${m}-02`, -1_000),
      tx(`${m}-2`, `${m}-03`, -2_000),
      tx(`${m}-3`, `${m}-04`, -9_000, { countAsSpending: false }),
    ]);
    expect(figures(household(rows))).toEqual({
      month: 3_000,
      average: 3_000,
      months: 6_000,
      weekdays: 6_000,
    });
  });

  it("shows nothing and no comparison for a merchant with only excluded rows", () => {
    const rows = ["2030-03", "2030-04", "2030-05", "2030-06"].map((m) =>
      tx(m, `${m}-05`, -4_000, { countAsSpending: false }),
    );
    const snapshot = household(rows);
    expect(figures(snapshot)).toEqual({ month: 0, average: 0, months: 0, weekdays: 0 });
    expect(merchantVersusUsual(snapshot, SHOP, TODAY)).toMatchObject({
      complete: false,
      usualMonthCents: 0,
    });
  });

  it("counts every spending line of a split and not its transfer line", () => {
    const split = tx("s", "2030-06-05", -10_000, {
      splits: [
        { categoryId: "food", amountCents: -3_000 },
        { categoryId: "home", amountCents: -2_000 },
        { categoryId: "move", amountCents: -5_000 },
      ],
    });
    expect(merchantSpentCents(household([split]), SHOP, TODAY)).toBe(5_000);
    expect(categoryMonthly(household([split]), "food", "2030-06").at(-1)?.cents).toBe(3_000);
  });

  it("goes below zero when a refund is larger than the month", () => {
    const snapshot = household([
      tx("c", "2030-06-05", -1_000),
      tx("r", "2030-06-06", 4_000),
      tx("p", "2030-05-05", -6_000),
    ]);
    expect(merchantSpentCents(snapshot, SHOP, TODAY)).toBe(-3_000);
    expect(merchantAverageCents(snapshot, SHOP, TODAY)).toBe(6_000);
  });

  it("nets a charge and its payback from another merchant", () => {
    const snapshot = household(
      [
        tx("c", "2030-06-05", -8_000),
        tx("b", "2030-06-07", 3_000, { merchant: "A friend", categoryId: "move" }),
      ],
      { paybackLinks: [{ id: "l", paybackId: "b", chargeId: "c", confirmed: true }] },
    );
    expect(merchantSpentCents(snapshot, SHOP, TODAY)).toBe(5_000);
    expect(merchantSpentCents(snapshot, "A friend", TODAY)).toBe(0);
  });

  it("keeps a fully repaid month in the average", () => {
    const snapshot = household(
      [
        tx("c", "2030-03-05", -6_000),
        tx("b", "2030-03-07", 6_000, { merchant: "A friend", categoryId: "move" }),
        tx("d", "2030-04-05", -6_000),
        tx("e", "2030-05-05", -6_000),
      ],
      { paybackLinks: [{ id: "l", paybackId: "b", chargeId: "c", confirmed: true }] },
    );
    expect(merchantAverageCents(snapshot, SHOP, TODAY)).toBe(4_000);
  });

  it("counts a pending charge once beside its posted row, and alone without one", () => {
    const snapshot = household([
      tx("w", "2030-06-05", -2_500, { pending: true }),
      tx("d", "2030-06-06", -2_500),
      tx("lone", "2030-06-10", -700, { pending: true }),
    ]);
    expect(merchantSpentCents(snapshot, SHOP, TODAY)).toBe(3_200);
  });

  const billed = ["2030-02", "2030-03", "2030-04", "2030-05"].map((m) => tx(m, `${m}-15`, -8_000));

  it("compares with a usual month that ignores excluded charges", () => {
    const excluded = billed.map((t) => tx(`x${t.id}`, t.date, -50_000, { countAsSpending: false }));
    const paid = tx("n", "2030-06-15", -9_000);
    expect(merchantVersusUsual(household([...billed, ...excluded, paid]), SHOP, TODAY)).toEqual(
      merchantVersusUsual(household([...billed, paid]), SHOP, TODAY),
    );
  });

  it("still reads a split bill as charged once a month", () => {
    const split = billed.map((t) => ({
      ...t,
      splits: [
        { categoryId: "food", amountCents: -3_000 },
        { categoryId: "home", amountCents: -5_000 },
      ],
    }));
    expect(merchantVersusUsual(household(split), SHOP, "2030-06-20").complete).toBe(false);
    expect(merchantVersusUsual(household(split), SHOP, "2030-06-20").usualToDateCents).toBe(8_000);
  });

  it("does not cancel a second pending charge when it compares", () => {
    const snapshot = household([
      ...billed,
      tx("w1", "2030-06-05", -2_000, { pending: true }),
      tx("w2", "2030-06-05", -2_000, { pending: true }),
      tx("d", "2030-06-06", -2_000),
    ]);
    const versus = merchantVersusUsual(snapshot, SHOP, TODAY);
    expect(merchantSpentCents(snapshot, SHOP, TODAY)).toBe(4_000);
    expect(versus.gapCents).toBe(4_000 - versus.usualToDateCents);
  });

  it("totals a month as its counted rows on Spending, for any household", () => {
    holds(snapshotArb, ({ snapshot, month }) => {
      for (const name of new Set(snapshot.transactions.map(sourceMerchantOf))) {
        const rows = snapshot.transactions.filter((t) => sourceMerchantOf(t) === name);
        const shown = merchantMonthly(snapshot, name, monthEnd(month)).find(
          (m) => m.month === month,
        );
        const listed = rows.filter((t) => monthOf(t.date) === month).map((t) => t.id);
        expect((shown?.cents ?? 0) + 0).toBe(countedSpentCents(snapshot, listed, month) + 0);
      }
    });
  });
});

describe("the merchant page labels the category of the rows it counts", () => {
  const label = (transactions: Transaction[], over: Partial<Snapshot> = {}) =>
    merchantTopCategoryId(
      merchantRows(
        household(transactions, {
          categories: [
            category("food"),
            category("home"),
            category("pay", "income"),
            category("move", "transfer"),
          ],
          ...over,
        }),
      ),
      SHOP,
    );
  const excluded = (id: string) =>
    tx(id, "2030-06-02", -100, { categoryId: "home", countAsSpending: false });

  it("ignores excluded rows however many there are", () => {
    expect(label([excluded("a"), excluded("b"), tx("c", "2030-06-03", -100)])).toBe("food");
  });

  it("shows none for a merchant with no counted rows", () => {
    expect(label([excluded("a")])).toBeNull();
    expect(label([tx("a", "2030-06-02", 500, { categoryId: "pay" })])).toBeNull();
    expect(label([tx("a", "2030-06-02", -500, { categoryId: "move" })])).toBeNull();
  });

  it("labels a merchant with only refunds by the refunds", () => {
    expect(label([tx("a", "2030-06-02", 500)])).toBe("food");
  });

  it("counts the spending lines of a split and not its other lines", () => {
    const split = tx("s", "2030-06-05", -10_000, {
      categoryId: "move",
      splits: [
        { categoryId: "move", amountCents: -2_000 },
        { categoryId: "home", amountCents: -3_000 },
        { categoryId: "home", amountCents: -5_000 },
      ],
    });
    const home = tx("h", "2030-06-06", -100, { categoryId: "home" });
    expect(label([tx("c", "2030-06-03", -100), split, home])).toBe("home");
  });

  it("counts a purchase once however many of its lines share a category", () => {
    const line = { categoryId: "home", amountCents: -100 };
    const split = tx("s", "2030-06-05", -300, { splits: [line, line, line] });
    expect(label([split, tx("c", "2030-06-03", -100), tx("d", "2030-06-04", -100)])).toBe("food");
  });

  it("leaves out a linked payback from the same merchant", () => {
    const paybackLinks = [{ id: "l", paybackId: "b", chargeId: "c", confirmed: true }];
    const rows = [
      tx("b", "2030-06-07", 100, { categoryId: "home" }),
      tx("c", "2030-06-05", -100),
      tx("d", "2030-06-06", -100),
    ];
    expect(label(rows, { paybackLinks })).toBe("food");
  });

  it("counts a pending charge and its posted row once", () => {
    const rows = [
      tx("w", "2030-06-05", -2_500, { categoryId: "home", pending: true }),
      tx("d", "2030-06-06", -2_500, { categoryId: "home" }),
      tx("x", "2030-06-10", -700),
      tx("y", "2030-06-11", -800),
    ];
    expect(label(rows)).toBe("food");
  });

  it("still finds a merchant that has no counted rows", () => {
    const rows = merchantRows(household([excluded("a")]));
    expect(rows.map((t) => [t.merchant, t.categoryId])).toEqual([[SHOP, null]]);
  });
});
