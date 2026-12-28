import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { type ScheduleEntry, scheduleView } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billRows, billsLeftCents } from "./bills.ts";
import { duesIn } from "./dues.ts";
import { projectedSpendCents } from "./figures.ts";
import { heroFigures } from "./hero.ts";

const [MONTH, TODAY] = ["2030-03", "2030-03-28"];

const bill = entry({
  name: "Elm Court",
  amountCents: -4_300,
  anchor: "2030-03-27",
  cadence: monthly(27),
  categoryId: "home",
});

const pay = entry({
  name: "Acme",
  amountCents: 90_000,
  anchor: "2030-03-27",
  cadence: monthly(27),
  categoryId: "pay",
});

const category = (id: string, kind: "expense" | "income") => ({
  id,
  name: id,
  group: "Home",
  kind,
  variability: "fixed" as const,
  rollover: false,
  emoji: "",
  disabled: false,
});

const ledger = (transactions: Transaction[], schedule: ScheduleEntry[] = [bill]): Snapshot => ({
  asOf: TODAY,
  accounts: [],
  categories: [category("home", "expense"), category("pay", "income")],
  transactions,
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  schedule,
});

const charge = (over: Partial<Transaction> = {}) =>
  row("2030-03-27", -4_300, "Elm Court", { id: "plaid:a", categoryId: "home", ...over });

const figures = (snapshot: Snapshot) => ({
  statuses: duesIn(snapshot, "2030-03-01", "2030-03-31", TODAY).map((d) => d.status),
  billsLeft: billsLeftCents(snapshot, MONTH, TODAY),
  rows: billRows(snapshot, MONTH, TODAY).map(({ planCents, paidCents, late }) => ({
    planCents,
    paidCents,
    late,
  })),
  spent: heroFigures(snapshot, MONTH, TODAY).spentCents,
  projected: projectedSpendCents(snapshot, MONTH, TODAY),
  flow: cashFlow(snapshot, "2030-03-01", "2030-03-31", { today: TODAY, projected: true })
    .expenseCents,
});

describe("a pending charge for a bill", () => {
  const waiting = ledger([charge({ pending: true })]);

  it("pays the bill, so the charge counts once", () => {
    expect(figures(waiting)).toMatchObject({
      statuses: ["paid"],
      billsLeft: 0,
      spent: 4_300,
      projected: 4_300,
      flow: 4_300,
    });
  });

  it("leaves every figure as it is once the charge posts", () => {
    expect(figures(waiting)).toEqual(figures(ledger([charge()])));
  });

  it("leaves the bill unpaid once the charge is gone", () => {
    expect(figures(ledger([]))).toMatchObject({ statuses: ["late"], billsLeft: 4_300 });
  });

  it("counts once beside its own posted row", () => {
    const both = ledger([charge({ pending: true }), charge({ id: "monarch:a" })]);
    expect(figures(both)).toEqual(figures(ledger([charge({ id: "monarch:a" })])));
    expect(duesIn(both, "2030-03-01", "2030-04-30", TODAY).flatMap((d) => d.payments)).toEqual([
      { transactionId: "monarch:a", cents: -4_300 },
    ]);
  });

  it("is not taken from an imported pending row, which may never post", () => {
    const imported = ledger([charge({ id: "monarch:b", pending: true })]);
    expect(figures(imported).statuses).toEqual(["late"]);
  });
});

describe("a pending paycheck", () => {
  const deposit = (over: Partial<Transaction> = {}) =>
    row("2030-03-27", 90_000, "Acme", { id: "plaid:p", categoryId: "pay", ...over });
  const income = (rows: Transaction[]) =>
    cashFlow(ledger(rows, [pay]), "2030-03-01", "2030-03-31", { today: TODAY }).incomeCents;

  it("leaves the income expected until the deposit posts", () => {
    expect(income([deposit({ pending: true })])).toBe(income([]));
    expect(income([deposit()])).toBe(90_000);
  });
});

describe("the schedule page with a pending charge", () => {
  const paidOn = (...dates: string[]) => dates.map((date) => charge({ id: `plaid:${date}`, date }));
  const view = (rows: Transaction[], today: string) =>
    scheduleView([bill], rows, { from: "2030-01-01", to: "2030-06-30" }, today);

  it("does not call a bill quiet that a pending charge just paid", () => {
    const waiting = charge({ id: "plaid:w", date: "2030-03-27", pending: true });
    const [row] = view([...paidOn("2030-01-27"), waiting], TODAY).rows.bills;
    expect(row).toMatchObject({ problem: null, nextDue: "2030-04-27" });
  });

  it("does not offer to end a bill that a pending charge just paid", () => {
    const waiting = charge({ id: "plaid:w", date: "2030-05-27", pending: true });
    const posted = paidOn("2030-01-27", "2030-02-27");
    expect(view(posted, "2030-05-28").edits).toMatchObject([{ reason: "ended" }]);
    expect(view([...posted, waiting], "2030-05-28").edits).toEqual([]);
  });
});
