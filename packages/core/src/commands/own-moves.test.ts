import { describe, expect, it } from "vitest";
import type { Account, Category, Snapshot, Transaction } from "../domain.ts";
import { pairedIds } from "../flows/net.ts";
import { scheduleView, suggest } from "../schedule/index.ts";
import { entry, monthly, rows } from "../testkit/schedule.ts";
import { cashFlowViews } from "../views/cash-flow.ts";
import { scheduleRefresh } from "./schedule-refresh.ts";

const TODAY = "2031-06-01";
const PAYDAYS = ["2031-02-09", "2031-03-09", "2031-04-09", "2031-05-09"];

const category = (id: string, name: string, kind: Category["kind"]) =>
  ({ id, name, group: "Household", kind }) as Category;
const CATEGORIES = [
  category("pay", "Paychecks", "income"),
  category("home", "Mortgage", "expense"),
  category("fees", "Services", "expense"),
];

const account = (id: string, name: string, type: Account["type"]) =>
  ({ id, name, type }) as Account;
const ACCOUNTS = [
  account("a1", "Checking", "cash"),
  account("a2", "Savings", "cash"),
  account("card", "Harbor Card", "credit"),
  account("loan", "Harbor Lending", "loan"),
];

interface Move {
  cents: number;
  other: string;
  merchant: string;
  categoryId: string;
}

const moves: [string, Move][] = [
  ["pay", { cents: 200_000, other: "a2", merchant: "From Savings", categoryId: "pay" }],
  [
    "a card payment",
    { cents: -90_000, other: "card", merchant: "Harbor Card", categoryId: "fees" },
  ],
  [
    "a loan payment",
    { cents: -140_000, other: "loan", merchant: "Harbor Lending", categoryId: "home" },
  ],
];

const home = (move: Move, over: Partial<Transaction> = {}, lag = 0) => {
  const name = ACCOUNTS.find((a) => a.id === move.other)?.name as string;
  const theirs = PAYDAYS.map((d) => d.replace(/09$/, `0${9 - lag}`));
  return [
    ...rows(PAYDAYS, move.cents, move.merchant, {
      categoryId: move.categoryId,
      counterparty: name,
      ...over,
    }),
    ...rows(theirs, -move.cents, "Other side", { accountId: move.other }),
  ];
};

const owned = (move: Move) =>
  entry({
    name: "Northwind",
    amountCents: move.cents,
    anchor: "2030-09-09",
    cadence: monthly(9),
    categoryId: move.categoryId,
  });

const read = (move: Move, history: Transaction[]) => {
  const kept = owned(move);
  const transactions = [...rows(["2031-04-09"], move.cents, "Northwind"), ...history];
  const snapshot = {
    transactions,
    categories: CATEGORIES,
    accounts: ACCOUNTS,
    budget: [],
    rules: [],
    schedule: [kept],
    asOf: TODAY,
  } as unknown as Snapshot;
  const range = { from: "2031-06-01", to: "2031-06-30" };
  const moved = pairedIds(snapshot);
  const view = scheduleView([kept], transactions, range, TODAY, CATEGORIES, moved);
  const saved = scheduleRefresh(snapshot, [kept], TODAY).save;
  const expectedIncome = () =>
    cashFlowViews({ ...snapshot, schedule: [kept, ...saved] }, "2031-06-01", "2031-06-30", TODAY)
      .projected.expectedIncomeCents;
  return {
    offered: view.edits.flatMap((e) => (e.reason === "payee" ? e.payee : [])),
    saved: saved.map((e) => e.name).filter((name) => name !== "Other side"),
    raw: suggest(transactions, [kept], TODAY, CATEGORIES, transactions, moved)
      .map((e) => e.name)
      .filter((name) => name !== "Other side"),
    expectedIncome,
  };
};

describe.each(moves)("%s between own accounts, filed by the bank", (_, move) => {
  it("is not offered as a new name, suggested or added to expected income", () => {
    const found = read(move, home(move));
    expect(found).toMatchObject({ offered: [], saved: [], raw: [] });
    expect(found.expectedIncome()).toBe(Math.max(0, move.cents));
  });

  it("is offered once the person has filed it, and is not suggested beside the offer", () => {
    expect(read(move, home(move, { categoryFromUser: true }))).toMatchObject({
      offered: [move.merchant],
      saved: [],
    });
  });

  it("is offered and not also suggested when the totals count it", () => {
    expect(read(move, home(move, {}, 4))).toMatchObject({ offered: [move.merchant], saved: [] });
  });
});
