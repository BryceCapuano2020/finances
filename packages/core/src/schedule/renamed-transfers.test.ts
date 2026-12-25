import { describe, expect, it } from "vitest";
import type { Account, Category, Transaction } from "../domain.ts";
import { proposeEdits, scheduleView } from "./index.ts";
import { entry, monthly, rows } from "./testkit.ts";

const TODAY = "2031-05-20";
const PAYDAYS = ["2031-02-09", "2031-03-09", "2031-04-09", "2031-05-09"];

const category = (id: string, name: string, kind: Category["kind"]): Category => ({
  id,
  name,
  group: "Household",
  kind,
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
});

const CATEGORIES = [
  category("pay", "Paychecks", "income"),
  category("rent", "Rent", "expense"),
  category("moves", "Transfer", "transfer"),
  category("card", "Credit Card Payment", "transfer"),
];

const work = entry({
  name: "Northwind",
  amountCents: 200_000,
  anchor: "2030-09-09",
  cadence: monthly(9),
});
const rent = entry({
  name: "Morgan Vale",
  amountCents: -140_000,
  anchor: "2030-09-09",
  cadence: monthly(9),
});

const paidOnce = (owned: typeof work) => rows(["2030-09-09"], owned.amountCents, owned.name);
const offers = (owned: typeof work, history: Transaction[]) =>
  proposeEdits([owned], [...paidOnce(owned), ...history], TODAY, CATEGORIES).filter(
    (e) => e.reason === "payee",
  );

describe("a transfer or card payment is never offered as a new name", () => {
  it.each<[string, Partial<Transaction>]>([
    ["the bank calls a transfer", { providerCategory: "TRANSFER_IN_ACCOUNT_TRANSFER" }],
    ["the bank calls a move from savings", { providerCategory: "TRANSFER_IN_SAVINGS" }],
    ["filed as a transfer", { categoryId: "moves" }],
    ["filed as a card payment", { categoryId: "card" }],
  ])("skips money in that %s", (_, over) => {
    expect(offers(work, rows(PAYDAYS, 200_000, "From Savings", over))).toEqual([]);
  });

  it.each<[string, Partial<Transaction>]>([
    ["the bank calls a card payment", { providerCategory: "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" }],
    ["filed as a card payment", { categoryId: "card" }],
    ["sent between accounts", { providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" }],
  ])("skips money out that %s", (_, over) => {
    expect(offers(rent, rows(PAYDAYS, -140_000, "Harbor Card", over))).toEqual([]);
  });

  it("skips a transfer that shares the old name", () => {
    const moved = rows(PAYDAYS, 200_000, "Northwind Savings", { categoryId: "moves" });
    expect(offers(work, moved)).toEqual([]);
  });

  it("still offers the employer when a transfer of the same amount sits beside it", () => {
    const history = [
      ...rows(PAYDAYS, 200_000, "Contoso", { categoryId: "pay" }),
      ...rows(PAYDAYS, 200_000, "From Savings", { categoryId: "moves" }),
    ];
    expect(offers(work, history)).toMatchObject([{ payee: "Contoso" }]);
  });

  it("still offers a landlord paid by bank transfer and filed as rent", () => {
    const over = { categoryId: "rent", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
    expect(offers(rent, rows(PAYDAYS, -140_000, "Robin Vale", over))).toMatchObject([
      { payee: "Robin Vale" },
    ]);
  });

  it("skips the arriving half of a transfer that has no category or code", () => {
    const sent = { accountId: "a2", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
    const history = [
      ...rows(PAYDAYS, 200_000, "Online Deposit"),
      ...rows(PAYDAYS, -200_000, "To Checking", sent),
    ];
    expect(offers(work, history)).toEqual([]);
  });

  it("offers a new employer whose pay is moved on to savings the same day", () => {
    const history = [
      ...rows(PAYDAYS, 200_000, "Contoso", { categoryId: "pay" }),
      ...rows(PAYDAYS, -200_000, "To Savings", { categoryId: "moves" }),
    ];
    expect(offers(work, history)).toMatchObject([{ payee: "Contoso" }]);
  });

  it("keeps a filed row when no categories are given", () => {
    const over = { categoryId: "rent", providerCategory: "TRANSFER_OUT_ACCOUNT_TRANSFER" };
    const history = rows(PAYDAYS, -140_000, "Robin Vale", over);
    const all = [...paidOnce(rent), ...history];
    expect(proposeEdits([rent], all, TODAY)).toMatchObject([{ payee: "Robin Vale" }]);
  });

  it("holds for the screen as well", () => {
    const history = [
      ...paidOnce(work),
      ...rows(PAYDAYS, 200_000, "From Savings", { categoryId: "moves" }),
    ];
    const range = { from: "2031-05-01", to: "2031-05-31" };
    expect(scheduleView([work], history, range, TODAY, CATEGORIES).edits).not.toContainEqual(
      expect.objectContaining({ reason: "payee" }),
    );
  });
});

describe("money moved between own accounts that only the counterparty gives away", () => {
  const account = (id: string, name: string) => ({ id, name }) as Account;
  const ACCOUNTS = [account("a1", "Checking"), account("a2", "Savings")];
  const left = (merchant: string, over: Partial<Transaction> = {}) =>
    rows(PAYDAYS, -200_000, merchant, { accountId: "a2", ...over });
  const offered = (history: Transaction[], accounts = ACCOUNTS) =>
    proposeEdits([work], [...paidOnce(work), ...history], TODAY, CATEGORIES, accounts).filter(
      (e) => e.reason === "payee",
    );

  it.each<[string, Transaction[]]>([
    [
      "the arriving row names the other account",
      [...rows(PAYDAYS, 200_000, "From Savings", { counterparty: "Savings" }), ...left("Out")],
    ],
    [
      "the leaving row names the account it went to",
      [
        ...rows(PAYDAYS, 200_000, "Online Deposit"),
        ...left("To Checking", { counterparty: "CHECKING" }),
      ],
    ],
  ])("is not offered when %s", (_, history) => {
    expect(offered(history)).toEqual([]);
    const all = [...paidOnce(work), ...history];
    const range = { from: "2031-05-01", to: "2031-05-31" };
    const view = scheduleView([work], all, range, TODAY, CATEGORIES, ACCOUNTS);
    expect(view.edits.filter((e) => e.reason === "payee")).toEqual([]);
  });

  it.each<[string, Transaction[]]>([
    [
      "nothing left the named account",
      rows(PAYDAYS, 200_000, "Contoso", { counterparty: "Savings" }),
    ],
    [
      "the counterparty is nobody's account",
      [...rows(PAYDAYS, 200_000, "Contoso", { counterparty: "Contoso" }), ...left("Out")],
    ],
    [
      "the counterparty is the row's own account",
      [...rows(PAYDAYS, 200_000, "Contoso", { counterparty: "Checking" }), ...left("Out")],
    ],
  ])("is still offered when %s", (_, history) => {
    expect(offered(history)).toHaveLength(1);
  });

  const pay = { counterparty: "Savings", categoryId: "pay" };

  it("is not offered when the bank's code filed the arriving row as income", () => {
    expect(offered([...rows(PAYDAYS, 200_000, "From Savings", pay), ...left("Out")])).toEqual([]);
  });

  it.each<[string, Partial<Transaction>]>([
    ["filed", { categoryFromUser: true }],
    ["split", { splits: [{ categoryId: "pay", amountCents: 200_000 }] }],
  ])("is still offered once the person has %s the row", (_, over) => {
    const arrived = rows(PAYDAYS, 200_000, "Contoso", { ...pay, ...over });
    expect(offered([...arrived, ...left("Out")])).toHaveLength(1);
  });

  it("is still offered when the other row names a third account", () => {
    const history = [
      ...rows(PAYDAYS, 200_000, "Contoso"),
      ...left("Out", { counterparty: "Brokerage" }),
    ];
    const three = [...ACCOUNTS, account("a3", "Brokerage")];
    expect(offered(history, three)).toHaveLength(1);
  });

  it("still offers a lender's new name when the loan account carries it", () => {
    const loan = { id: "a2", name: "Harbor Lending", type: "loan" } as Account;
    const history = [
      ...paidOnce(rent),
      ...rows(PAYDAYS, -140_000, "Harbor Lending", { counterparty: "Harbor Lending" }),
      ...rows(PAYDAYS, 140_000, "Payment received", { accountId: "a2" }),
    ];
    const accounts = [ACCOUNTS[0] as Account, loan];
    const edits = proposeEdits([rent], history, TODAY, CATEGORIES, accounts);
    expect(edits).toMatchObject([{ payee: "Harbor Lending" }]);
  });

  it("goes by the bank's name for an account the owner renamed", () => {
    const renamed = [
      ACCOUNTS[0] as Account,
      { id: "a2", name: "Rainy day", sourceName: "Savings" },
    ];
    const history = [
      ...rows(PAYDAYS, 200_000, "From Savings", { counterparty: "Savings" }),
      ...left("Out"),
    ];
    expect(offered(history, renamed as Account[])).toEqual([]);
  });
});
