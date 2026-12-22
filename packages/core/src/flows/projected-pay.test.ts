import { describe, expect, it } from "vitest";
import { owedPaychecks } from "../budget/dues.ts";
import { scheduleRefresh } from "../commands/schedule-refresh.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { row, rows } from "../testkit/schedule.ts";
import { cashFlow } from "./cash-flow.ts";

const TODAY = "2031-12-21";
const PAY = { categoryId: "pay" };
const REGULAR = 213_700;
const CLINIC = 64_100;

const borealis = [
  ...rows(
    ["07-09", "07-23", "08-06", "08-20", "09-03", "09-17", "10-01", "10-15", "10-29"].map(
      (day) => `2031-${day}`,
    ),
    REGULAR,
    "Borealis Robotics",
    PAY,
  ),
  row("2031-11-12", REGULAR, "Borealis", PAY),
  row("2031-11-12", 480_300, "Borealis", PAY),
  row("2031-11-25", REGULAR, "Borealis", PAY),
  row("2031-12-10", REGULAR, "BOREALIS ROBOTICS", PAY),
];

const clinic = rows(
  ["07", "08", "09", "10", "11"].map((month) => `2031-${month}-28`),
  CLINIC,
  "Juniper Clinic",
  PAY,
);

const ended = rows(
  ["05-02", "05-16", "05-30", "06-13", "06-27", "07-11"].map((day) => `2031-${day}`),
  51_900,
  "Old Harbor Cafe",
  PAY,
);

const synced = (transactions: Transaction[]): Snapshot => {
  const ledger: Snapshot = {
    asOf: TODAY,
    accounts: [],
    categories: [
      {
        id: "rent",
        name: "Rent",
        group: "Home",
        kind: "expense",
        variability: "fixed",
        rollover: false,
        emoji: "",
        disabled: false,
      },
      {
        id: "pay",
        name: "Paychecks",
        group: "Income",
        kind: "income",
        variability: "flexible",
        rollover: false,
        emoji: "",
        disabled: false,
      },
    ],
    transactions,
    budget: [],
    recurring: [],
    rules: [],
    holdings: [],
  };
  return { ...ledger, schedule: scheduleRefresh(ledger, [], TODAY).save };
};

const expected = (snapshot: Snapshot) =>
  owedPaychecks(snapshot, TODAY, "2031-12-31").map((d) => [d.dueOn, d.expectedCents]);

const projected = (snapshot: Snapshot) =>
  cashFlow(snapshot, "2031-12-01", "2031-12-31", { today: TODAY, projected: true }).nodes.find(
    (n) => n.id === "inc:pay",
  )?.projectedCents;

describe("the projected cash flow after a sync's suggestions", () => {
  it("expects the usual pay when the payer's name varies and one date carried a bonus", () => {
    const snapshot = synced(borealis);
    expect(expected(snapshot)).toEqual([["2031-12-24", REGULAR]]);
    expect(projected(snapshot)).toBe(REGULAR);
  });

  it("keeps two employers apart and leaves a job that ended out", () => {
    const snapshot = synced([...borealis, ...clinic, ...ended]);
    expect(expected(snapshot)).toEqual([
      ["2031-12-24", REGULAR],
      ["2031-12-28", CLINIC],
    ]);
    expect(projected(snapshot)).toBe(REGULAR + CLINIC);
  });

  it("expects rent that is still due after the payee's name changed", () => {
    const home = { categoryId: "rent" };
    const paid = (days: string[], payee: string) =>
      rows(
        days.map((day) => `2031-${day}`),
        -141_300,
        payee,
        home,
      );
    const snapshot = synced([
      ...borealis,
      ...paid(["06-24", "07-24", "08-24", "09-24"], "Maple Homes"),
      ...paid(["10-24", "11-24"], "Transfer To Sam Lee"),
    ]);
    const rent = cashFlow(snapshot, "2031-12-01", "2031-12-31", {
      today: TODAY,
      projected: true,
    }).nodes.find((n) => n.id === "cat:rent");
    expect(rent?.projectedCents).toBe(141_300);
  });
});
