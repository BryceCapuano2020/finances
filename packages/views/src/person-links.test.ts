import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { review } from "./review/index.ts";
import { transaction } from "./transaction.ts";
import { transactions } from "./transactions.ts";

const snapshot = demoSnapshot();
const context = { snapshot, today: snapshot.asOf };

describe("where a person is reached from", () => {
  test("a transaction with a person links the person in place of the merchant", () => {
    expect(transaction(context, { id: "t-morgan-0" })).toMatchObject({
      person: "Morgan Reyes",
      merchantId: null,
    });
    const other = snapshot.transactions.find((t) => t.merchant !== "Morgan Reyes");
    expect(transaction(context, { id: other?.id })).toMatchObject({ person: null });
  });

  test("a search names the people it matches, once each", () => {
    expect(transactions(context, { query: { text: "morg" } })).toMatchObject({
      people: [{ name: "Morgan Reyes", initials: "MR" }],
    });
    expect(transactions(context, {})).toMatchObject({ people: [] });
  });

  test("a review card names its person", () => {
    const rows = snapshot.transactions.flatMap((t) =>
      t.id === "t-morgan-0" ? [{ ...t, reviewed: false, categoryId: null }] : [],
    );
    const made = { ...context, snapshot: { ...snapshot, transactions: rows, paybackLinks: [] } };
    expect(review(made, {})).toMatchObject({ card: { person: "Morgan Reyes" } });
  });
});
