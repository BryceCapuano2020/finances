import { demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { describe, expect, test } from "vitest";
import { categoryPage } from "./category-page.ts";
import { merchantPage } from "./merchant.ts";

const base = demoSnapshot();
const today = base.asOf;
const template = base.transactions[0] as Transaction;
const tx = (id: string, over: Partial<Transaction>): Transaction => ({
  ...template,
  id,
  date: today,
  merchant: "Sample Stall",
  categoryId: "groceries",
  pending: false,
  countAsSpending: true,
  ...over,
});
const snapshot = (transactions: Transaction[], more: Partial<Snapshot> = {}): Snapshot => ({
  ...base,
  transactions,
  transferPairs: [],
  paybackLinks: [],
  rules: [],
  ...more,
});
const rowsOf = (s: Snapshot) => {
  const view = categoryPage({ snapshot: s, today }, { id: "groceries" }) as {
    days: {
      rows: { id: string; opens: string; net: { value: string } | null; tags: string[] }[];
    }[];
  };
  return view.days.flatMap((d) => d.rows);
};

describe("category page rows", () => {
  test("a split line opens its transaction", () => {
    const split = tx("s", {
      amountCents: -3000,
      categoryId: null,
      splits: [
        { categoryId: "groceries", amountCents: -2000 },
        { categoryId: "restaurants", amountCents: -1000 },
      ],
    });
    expect(rowsOf(snapshot([split])).map((r) => r.opens)).toEqual(["s"]);
  });

  test("a paid back charge shows its net and who paid", () => {
    const rows = rowsOf(
      snapshot([tx("c", { amountCents: -10_000 }), tx("p", { amountCents: 4000 })], {
        paybackLinks: [{ id: "l", chargeId: "c", paybackId: "p", confirmed: true }],
      }),
    );
    const charge = rows.find((r) => r.opens === "c");
    expect(charge?.net?.value).toBe("$60");
    expect(charge?.tags).toContain("Paid back $40");
  });
});

describe("merchant page", () => {
  test("opens for a merchant known only from older rows", () => {
    const older = tx("old", { merchant: "Bygone Shop", date: "2020-01-02", amountCents: -500 });
    const view = merchantPage(
      { snapshot: snapshot([]), today, older: [older] },
      { id: "Bygone Shop" },
    ) as { missing: string | null; visits: { opens: string }[] };
    expect(view.missing).toBeNull();
    expect(view.visits.map((r) => r.opens)).toEqual(["old"]);
  });
});

describe("merchant page category", () => {
  test("names the category of the rows its figures count", () => {
    const hidden = { categoryId: "restaurants", countAsSpending: false, amountCents: -100 };
    const view = merchantPage(
      {
        snapshot: snapshot([tx("a", hidden), tx("b", hidden), tx("c", { amountCents: -100 })]),
        today,
      },
      { id: "Sample Stall" },
    ) as { category: { id: string } | null };
    expect(view.category?.id).toBe("groceries");
  });
});
