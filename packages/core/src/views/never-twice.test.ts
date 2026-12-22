import { describe, expect, it } from "vitest";
import { billCardRows } from "../budget/bills.ts";
import type { Category, Snapshot, Transaction } from "../domain.ts";
import { type ScheduleEntry, suggest } from "../schedule/index.ts";
import { entry, monthly, rows } from "../testkit/schedule.ts";

const TODAY = "2031-05-20";
const MONTH = "2031-05";

const category = (id: string, name: string, kind: Category["kind"]): Category => ({
  id,
  name,
  group: name,
  kind,
  variability: kind === "expense" ? "fixed" : null,
  rollover: false,
  emoji: "",
  disabled: false,
});

const CATEGORIES = [category("fun", "Fun", "expense"), category("move", "Transfers", "transfer")];

const listed = (transactions: Transaction[], stored: ScheduleEntry[]) => {
  const schedule = [...stored, ...suggest(transactions, stored, TODAY, CATEGORIES)];
  const snapshot: Snapshot = {
    asOf: TODAY,
    accounts: [],
    categories: CATEGORIES,
    transactions,
    budget: [],
    recurring: [],
    schedule,
    rules: [],
    holdings: [],
  };
  return billCardRows(snapshot, MONTH, TODAY).map((r) => r.name);
};

describe("money that is already counted", () => {
  it("never lists a payee offered as an edit as a second bill", () => {
    const owned = entry({
      name: "Streambox",
      amountCents: -2_000,
      anchor: "2030-09-09",
      cadence: monthly(9),
      categoryId: "fun",
    });
    const history = [
      ...rows(["2030-09-09", "2030-10-09", "2030-11-09", "2030-12-09"], -2_000, "Streambox", {
        categoryId: "fun",
      }),
      ...rows(["2031-02-09", "2031-03-09", "2031-04-09", "2031-05-09"], -2_000, "Vidbox Plus", {
        categoryId: "fun",
        providerCategory: "ENTERTAINMENT_TV_AND_MOVIES",
      }),
    ];
    expect(listed(history, [owned])).toEqual(["Fun"]);
    expect(suggest(history, [owned], TODAY, CATEGORIES)).toEqual([]);
  });

  it("never lists a card payment or a transfer between own accounts as a bill", () => {
    const days = ["2031-01-12", "2031-02-12", "2031-03-12", "2031-04-12", "2031-05-12"];
    const own = (merchant: string, accountId: string, cents: number, providerCategory: string) =>
      rows(days, cents, merchant, { accountId, categoryId: "move", providerCategory });
    const history = [
      ...own("Card payment", "checking", -90_000, "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"),
      ...own("Payment received", "card", 90_000, "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"),
      ...own("Transfer to savings", "checking", -20_000, "TRANSFER_OUT_ACCOUNT_TRANSFER"),
      ...own("Transfer from checking", "savings", 20_000, "TRANSFER_IN_ACCOUNT_TRANSFER"),
    ];
    expect(listed(history, [])).toEqual([]);
    expect(suggest(history, [], TODAY, CATEGORIES)).toEqual([]);
  });
});
