import { demoSnapshot, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { addEntry, entryOf } from "./add-entry.ts";

const TODAY = "2030-01-15";
const snapshot = (accounts: object[] = []): Snapshot => ({
  ...demoSnapshot(),
  accounts: accounts as Snapshot["accounts"],
});
const cash = { id: "hand:a1", name: "Cash", openedOn: "2030-01-01" };
const form = (over: object = {}) => ({
  at: 1_900_000_000_000,
  seed: "11111111-2222-4333-8444-555555555555",
  income: false,
  amount: "12.50",
  merchant: " Stall ",
  date: "",
  categoryId: "",
  account: "",
  now: "",
  ...over,
});
const view = (params: object, accounts: object[] = []) =>
  addEntry({ snapshot: snapshot(accounts), today: TODAY }, { ...params }) as Record<string, any>;

describe("the add form", () => {
  it("offers accounts made by hand, then the ones it can make", () => {
    const shown = view(form(), [cash, { id: "bank", name: "Checking" }]);
    expect(shown.accounts).toEqual([
      { value: "hand:a1", label: "Cash", hint: null },
      { value: "new:other", label: "Other", hint: "New" },
    ]);
    expect(shown).toMatchObject({
      title: "Add transaction",
      save: "Add",
      account: "hand:a1",
      date: TODAY,
      firstDay: "2000-01-01",
      today: TODAY,
      category: "Automatic",
      nowLabel: null,
    });
  });

  it("asks what is left in a new account for a charge and what is there for income", () => {
    expect(view(form({ account: "new:cash" })).nowLabel).toBe("Cash left");
    expect(view(form({ account: "new:other", income: true })).nowLabel).toBe("Balance now");
  });

  describe("when the chosen new account has been made since", () => {
    const stale = form({ account: "new:cash", now: "20" });
    const ownRow = { id: entryOf(snapshot(), TODAY, stale).id, accountId: "hand:a1" };
    const after = { ...snapshot([cash]), transactions: [ownRow] as Snapshot["transactions"] };

    it("moves to the real one and drops the balance field", () => {
      expect(view(stale, [cash])).toMatchObject({ account: "hand:a1", nowLabel: null });
      expect(entryOf(snapshot([cash]), TODAY, stale)).toMatchObject({
        accountId: "hand:a1",
        newAccount: null,
        nowCents: 0,
      });
    });

    it("sends an unanswered first try again as it was", () => {
      expect(entryOf(after, TODAY, stale)).toEqual(entryOf(snapshot(), TODAY, stale));
    });

    it("shows the real account for that try too", () => {
      expect(addEntry({ snapshot: after, today: TODAY }, { ...stale })).toMatchObject({
        account: "hand:a1",
        nowLabel: null,
      });
    });

    it("matches the account by the name web makes it under", () => {
      const renamed = { ...cash, name: "Wallet", userName: "CASH" };
      expect(view(stale, [renamed]).account).toBe("hand:a1");
      expect(view(form({ account: "new:other" }), [renamed]).account).toBe("new:other");
    });
  });

  it("makes the entry web sends", () => {
    const made = entryOf(snapshot([cash]), TODAY, form());
    expect(made).toMatchObject({
      accountId: "hand:a1",
      newAccount: null,
      nowCents: 0,
      date: TODAY,
      cents: 1250,
      income: false,
      merchant: " Stall ",
      categoryId: null,
    });
    expect(made.id).toMatch(/^hand:[0-9a-f-]{36}$/);
    expect(entryOf(snapshot([cash]), TODAY, form()).id).toBe(made.id);
  });

  it("says what is missing in web's words", () => {
    const refused = (over: object) => () => entryOf(snapshot(), TODAY, form(over));
    expect(refused({ amount: "" })).toThrow("Enter an amount");
    expect(refused({ amount: "abc" })).toThrow("Enter an amount");
    expect(refused({ merchant: "  " })).toThrow("Enter a merchant");
    expect(refused({ account: "new:cash", now: "abc" })).toThrow("Enter Cash left as an amount");
    expect(refused({ date: "2030-01-16" })).toThrow("date cannot be after today");
    expect(refused({ date: "1999-12-31" })).toThrow("date cannot be before 2000");
  });
});
