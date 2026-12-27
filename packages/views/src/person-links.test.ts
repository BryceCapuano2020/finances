import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { personPage } from "./person.ts";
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

describe("a person known only through a hidden account", () => {
  const [template] = snapshot.transactions as [(typeof snapshot.transactions)[number]];
  const row = {
    ...template,
    id: "quiet",
    accountId: "wallet",
    merchant: "Ada Sample",
    rawDescription: "PAYMENT FROM ADA SAMPLE",
    providerCategory: "",
    categoryId: null,
    notes: "",
    reviewed: false,
    pending: false,
  };
  const [account] = snapshot.accounts as [(typeof snapshot.accounts)[number]];
  const made = (hidden: boolean) => ({
    ...context,
    snapshot: {
      ...snapshot,
      accounts: [{ ...account, id: "wallet", institution: "Venmo", hidden }],
      transactions: [row],
      paybackLinks: [],
      transferPairs: [],
    },
  });

  test("is offered when the page can show them", () => {
    expect(transaction(made(false), { id: "quiet" })).toMatchObject({ person: "Ada Sample" });
    expect(transactions(made(false), { query: { text: "ada" } })).toMatchObject({
      people: [{ name: "Ada Sample" }],
    });
    expect(personPage(made(false), { id: "Ada Sample" })).toMatchObject({ empty: null });
  });

  test("is not offered when the page would show none of their rows", () => {
    expect(personPage(made(true), { id: "Ada Sample" })).toMatchObject({ empty: "None" });
    expect(transaction(made(true), { id: "quiet" })).toMatchObject({ person: null });
    expect(transactions(made(true), { query: { text: "ada" } })).toMatchObject({ people: [] });
    expect(review(made(true), {})).not.toMatchObject({ card: { person: "Ada Sample" } });
  });
});
