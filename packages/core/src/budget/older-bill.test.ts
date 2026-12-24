import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { account, category, tx, withSnapshot } from "../insights/testkit.ts";
import { entry, monthly } from "../testkit/schedule.ts";
import { billsView } from "../views/bills.ts";
import { planView } from "../views/plan.ts";
import { calendarView } from "../views/spending.ts";
import { mergeOlderCategory, windowed } from "./older.ts";
import { olderWhere } from "./older-range.ts";

const TODAY = "2030-06-20";
const gym = entry({
  id: "gym",
  name: "Northwind",
  amountCents: -5_000,
  anchor: "2030-01-02",
  categoryId: "dining",
  cadence: monthly(2),
});
const charge = (id: string, date: string, over: Partial<Transaction> = {}) =>
  tx({
    id,
    accountId: "a1",
    date,
    amountCents: -5_000,
    merchant: "Northwind",
    categoryId: "dining",
    ...over,
  });
const household = (transactions: Transaction[], schedule = [gym]) =>
  withSnapshot({
    asOf: TODAY,
    categories: [category({ id: "dining" })],
    accounts: [account({ id: "a1" })],
    transactions,
    schedule,
  });
const early = [
  charge("m4", "2030-04-02"),
  charge("m5", "2030-05-01"),
  charge("june", "2030-05-31"),
  charge("extra", "2030-06-10"),
];
const figures = (s: Snapshot) => [
  planView(s, "2030-06"),
  billsView(s, "2030-06", TODAY),
  calendarView(s, "2030-06", TODAY),
];
const same = (full: Snapshot) =>
  expect(figures(windowed(full, "2030-06-01"))).toEqual(figures(full));

describe("a bill paid just before the loaded rows", () => {
  it("leaves a later charge in its category", () => {
    same(household(early));
  });

  it("leaves a later charge in its category when the payment was late", () => {
    same(
      household([
        charge("m4", "2030-04-02"),
        charge("may", "2030-05-28"),
        charge("june", "2030-05-31"),
        charge("extra", "2030-06-10"),
      ]),
    );
  });

  it("leaves a later charge in its category for a yearly bill", () => {
    const yearly = { every: "month", interval: 12, day: 2 } as const;
    const bill = { ...gym, anchor: "2029-06-02", cadence: yearly };
    same(
      household(
        [charge("last", "2029-06-02"), charge("june", "2030-05-20"), charge("extra", "2030-06-10")],
        [bill],
      ),
    );
  });
});

describe("a bill always paid early", () => {
  it("reads as paid, however long it has been paid that way", () => {
    const rent = { ...gym, anchor: "2029-07-01", cadence: monthly(1) };
    const paid = [
      "2029-06-20",
      "2029-07-20",
      "2029-08-20",
      "2029-09-20",
      "2029-10-20",
      "2029-11-20",
      "2029-12-20",
      "2030-01-20",
      "2030-02-20",
      "2030-03-20",
      "2030-04-20",
      "2030-05-20",
    ];
    same(
      household(
        paid.map((date, i) => charge(`p${i}`, date)),
        [rent],
      ),
    );
  });
});

describe("the rows sent from before the loaded ones", () => {
  const sent = (full: Snapshot) => windowed(full, "2030-06-01").older;
  const ids = (full: Snapshot) => sent(full)?.claimable?.map((t) => t.id);

  it("are the ones an entry could claim", () => {
    const other = charge("other", "2030-05-20", { merchant: "Fabrikam", categoryId: null });
    expect(ids(household([...early, other]))).toEqual(["m4", "m5", "june"]);
  });

  it("are none without a schedule or a confirmed entry", () => {
    expect(ids(household(early, []))).toBeUndefined();
    expect(ids(household(early, [{ ...gym, state: "dismissed" }]))).toBeUndefined();
  });

  it("follow an account limit and a category merge", () => {
    const older = sent(household(early));
    if (!older) throw new Error("no older rows");
    expect(olderWhere(older, (t) => t.accountId === "other").claimable).toEqual([]);
    const merged = mergeOlderCategory(older, "dining", "food").claimable;
    expect(merged?.map((t) => t.categoryId)).toEqual(["food", "food", "food"]);
  });
});
