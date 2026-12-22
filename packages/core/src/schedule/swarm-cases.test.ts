// Bill, paycheck and subscription findings from the 2026-12-21 swarm. Synthetic households.
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import {
  billTotals,
  dueDates,
  nextPaycheck,
  proposeEdits,
  type ScheduleEntry,
  settle,
  suggest,
  unpaid,
} from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";

/** What the owner sees after confirming every suggestion. */
const confirmed = (history: Transaction[], today: string): ScheduleEntry[] =>
  suggest(history, [], today).map((e) => ({ ...e, state: "confirmed" }));

const month = (entries: ScheduleEntry[], history: Transaction[], ym: string, today: string) =>
  billTotals(settle(entries, history, `${ym}-01`, `${ym}-31`, today), `${ym}-01`, `${ym}-31`);

const next = (entries: ScheduleEntry[], history: Transaction[], today: string) => {
  const due = nextPaycheck(
    settle(entries, history, addDays(today, -40), addDays(today, 70), today),
    today,
  );
  return due && [due.dueOn, due.expectedCents];
};

const biweekly = { every: "week", interval: 2 } as const;
const PAYDAYS = ["2026-10-23", "2026-11-06", "2026-11-20", "2026-12-04"];
const pay = (date: string, cents = 250_000, over: Partial<Transaction> = {}) =>
  row(date, cents, "Northwind Payroll", { providerCategory: "INCOME_WAGES", ...over });

describe("names", () => {
  const amazon = entry({
    name: "Amazon",
    amountCents: -1500,
    anchor: "2026-09-05",
    cadence: monthly(5),
  });
  const orders = rows(["2026-09-05", "2026-10-05", "2026-11-05"], -1500, "Amazon");

  it("3. a marked bill survives another purchase at the same merchant", () => {
    const history = [
      ...orders,
      row("2026-11-20", -6000, "Amazon"),
      row("2026-12-05", -1500, "Amazon"),
    ];
    expect(settle([amazon], history, "2026-12-01", "2026-12-31", "2026-12-21")).toMatchObject([
      { status: "paid", paidCents: 1500 },
    ]);
  });

  const december = (...extra: Transaction[]) =>
    settle([amazon], [...orders, ...extra], "2026-12-01", "2026-12-31", "2026-12-21")[0];
  const order = (date: string, cents: number) => row(date, -cents, "Amazon");

  it("3. an order never pays the membership that has not been charged", () => {
    expect(december(order("2026-11-20", 6000))).toMatchObject({ status: "late", paidCents: 0 });
  });

  it.each([
    ["a $60 order", 6000],
    ["a $7 purchase", 700],
  ])("3. %s on the due date neither pays nor part pays it", (_, cents) => {
    const history = [order("2026-10-20", 4000), order("2026-12-05", cents)];
    expect(december(...history)).toMatchObject({ status: "late", paidCents: 0 });
    expect(proposeEdits([amazon], [...orders, ...history], "2026-12-21")).toEqual([]);
  });

  it("3. two orders in one cycle mark the shop, with no charge among them", () => {
    const history = [order("2026-12-04", 6000), order("2026-12-06", 2300)];
    expect(december(...history)).toMatchObject({ status: "late", paidCents: 0 });
  });

  it.each([
    ["the real charge, with an order beside it", 1500],
    ["a small rise to $17", 1700],
  ])("3. %s still pays it", (_, cents) => {
    const history = [order("2026-10-20", 4000), order("2026-12-04", 6000)];
    expect(december(...history, order("2026-12-05", cents))).toMatchObject({
      status: "paid",
      paidCents: cents,
    });
  });

  it("4. expects nothing from a job that ended months ago", () => {
    const history = ["05-01", "05-15", "05-29", "06-12", "06-26", "07-10"].map((d) =>
      pay(`2026-${d}`),
    );
    const found = suggest(history, [], "2026-12-21");
    expect(found.every((e) => e.strength === "weak")).toBe(true);
    expect(next(found, history, "2026-12-21")).toBeNull();
  });

  it("5. counts a paycheck once when the imported entry spells the payer differently", () => {
    const imported = entry({
      name: "Bluefin Labs",
      amountCents: 300_000,
      anchor: "2026-12-25",
      cadence: biweekly,
    });
    const history = rows(
      ["2026-10-30", "2026-11-13", "2026-11-27", "2026-12-11"],
      300_000,
      "BLUEFIN LABS PAYROLL",
    );
    expect(suggest(history, [imported], "2026-12-21")).toEqual([]);
    const dues = settle([imported], history, "2026-12-01", "2026-12-31", "2026-12-21");
    expect(dues.map((d) => [d.dueOn, d.status])).toEqual([
      ["2026-12-11", "paid"],
      ["2026-12-25", "due"],
    ]);
  });

  const apple = (id: string, amountCents: number) =>
    entry({ id, name: "Apple", amountCents, anchor: "2026-12-06", cadence: monthly(6) });

  it("6. one charge pays only one of two bills with the same merchant name", () => {
    const bills = [apple("music", -1000), apple("cloud", -1100)];
    const history = [row("2026-12-05", -1000, "Apple")];
    expect(month(bills, history, "2026-12", "2026-12-21").leftCents).toBe(1100);
  });

  const gym = entry({
    name: "GC*0042",
    amountCents: -4000,
    anchor: "2026-09-05",
    cadence: monthly(5),
  });
  const visits = rows(["2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05"], -4000, "GC*0042");

  it("7. renaming a paid bill's charge keeps the bill paid", () => {
    const renamed = visits.map((t) => ({ ...t, merchant: "Gym", sourceMerchant: "GC*0042" }));
    expect(month([gym], renamed, "2026-12", "2026-12-21").leftCents).toBe(0);
  });

  it("9. a bill stays paid when the processor changes the merchant's spelling", () => {
    const bill = entry({
      name: "Iron Oak Gym",
      amountCents: -4000,
      categoryId: "gym",
      anchor: "2026-09-05",
      cadence: monthly(5),
    });
    const history = [
      ...rows(["2026-09-05", "2026-10-05", "2026-11-05"], -4000, "Iron Oak Gym", {
        categoryId: "gym",
      }),
      row("2026-12-05", -4000, "IRONOAK FITNESS 0042", { categoryId: "gym" }),
    ];
    expect(month([bill], history, "2026-12", "2026-12-21").leftCents).toBe(0);
  });

  it("10. two spellings of one subscription are one bill", () => {
    const history = rows(["2026-09-25", "2026-10-25", "2026-11-25"], -2000, "Streambox.com");
    const imported = entry({
      name: "Streambox",
      amountCents: -2000,
      anchor: "2026-12-25",
      cadence: monthly(25),
    });
    expect(suggest(history, [imported], "2026-12-10")).toEqual([]);
    expect(month([imported], history, "2026-12", "2026-12-10").totalCents).toBe(2000);
  });
});

describe("time", () => {
  const weekly = (from: string, count: number) =>
    Array.from({ length: count }, (_, i) => addDays(from, i * 7));

  it("2. a weekly bill leaves the three weeks still due", () => {
    const history = rows(weekly("2026-07-03", 23), -30_000, "Little Oaks");
    const entries = confirmed(history, "2026-12-08");
    expect(month(entries, history, "2026-12", "2026-12-08").leftCents).toBe(90_000);
  });

  it("3. rent paid in two halves is paid", () => {
    const rent = entry({ name: "Elm Court", amountCents: -180_000, anchor: "2026-08-01" });
    const dates = ["08", "09", "10", "11", "12"].flatMap((m) => [`2026-${m}-01`, `2026-${m}-15`]);
    const history = rows(dates, -90_000, "Elm Court");
    expect(month([rent], history, "2026-12", "2026-12-21")).toMatchObject({
      paidCents: 180_000,
      leftCents: 0,
    });
  });

  it("4. rent paid on the 30th pays the 1st", () => {
    const dates = ["2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-10-30"];
    const history = rows(dates, -180_000, "Elm Court");
    const entries = confirmed(history, "2026-11-05");
    expect(entries.map((e) => e.cadence)).toEqual([monthly(1)]);
    expect(month(entries, history, "2026-11", "2026-11-05").leftCents).toBe(0);
  });

  const paydays = (dates: string[], today: string, to: string) => {
    const history = dates.map((d) => pay(d, 200_000));
    return settle(confirmed(history, today), history, addDays(today, 1), to, today)
      .filter((d) => d.status !== "paid")
      .map((d) => d.dueOn);
  };

  it("6. expects the end-of-month paycheck when paid on the 15th and last day", () => {
    const dates = ["06-15", "06-30", "07-15", "07-31", "08-14", "08-31", "09-15"];
    expect(
      paydays(
        dates.map((d) => `2026-${d}`),
        "2026-09-16",
        "2026-09-30",
      ),
    ).toEqual(["2026-09-30"]);
  });

  it("6. adds no paycheck that lands next month when paid on the 1st and 15th", () => {
    const dates = [
      "2025-12-15",
      "2025-12-31",
      "2026-01-15",
      "2026-01-30",
      "2026-02-13",
      "2026-02-27",
      "2026-03-13",
    ];
    expect(paydays(dates, "2026-03-16", "2026-03-31")).toEqual([]);
  });

  it("7. expects nothing more in November once Oct 30 has paid it", () => {
    const dates = ["2026-07-01", "2026-07-31", "2026-09-01", "2026-10-01", "2026-10-30"];
    expect(paydays(dates, "2026-11-05", "2026-11-30")).toEqual([]);
    expect(paydays(dates, "2026-11-05", "2026-12-01")).toEqual(["2026-12-01"]);
  });

  const job = () =>
    entry({
      name: "Northwind Payroll",
      amountCents: 250_000,
      anchor: "2026-10-23",
      cadence: biweekly,
    });

  it("8. still expects today's paycheck before the deposit posts", () => {
    const history = PAYDAYS.map((d) => pay(d));
    expect(next([job()], history, "2026-12-18")).toEqual(["2026-12-18", 250_000]);
  });

  it("9. a bonus a week after payday keeps the next paycheck and three January paydays", () => {
    const history = [...PAYDAYS.map((d) => pay(d)), pay("2026-12-11", 500_000)];
    expect(next(confirmed(history, "2026-12-12"), history, "2026-12-12")).toEqual([
      "2026-12-18",
      250_000,
    ]);
    expect(dueDates(job(), "2027-01-01", "2027-01-31")).toHaveLength(3);
  });

  it("11. a yearly premium is not due again the next month", () => {
    const premium = entry({
      name: "Northwind Mutual",
      amountCents: -120_000,
      anchor: "2026-12-10",
      cadence: { every: "month", interval: 12, day: 10 },
    });
    const history = [row("2026-12-10", -120_000, "Northwind Mutual")];
    expect(month([premium], history, "2027-01", "2027-01-05").totalCents).toBe(0);
  });
});

describe("people", () => {
  const rent = entry({ name: "Maple Court", amountCents: -180_000, anchor: "2026-09-01" });

  it("4. a roommate's half leaves the rent paid", () => {
    const history = [
      row("2026-12-01", -180_000, "Maple Court"),
      row("2026-12-02", 90_000, "Zelle"),
    ];
    expect(month([rent], history, "2026-12", "2026-12-21")).toMatchObject({
      paidCents: 180_000,
      leftCents: 0,
    });
  });

  const fortnights = ["10-09", "10-23", "11-06", "11-20", "12-04", "12-18"].map((d) => `2026-${d}`);

  it("6. pay split between checking and savings is one paycheck", () => {
    const history = fortnights.flatMap((d) => [
      pay(d),
      pay(d, 50_000, { id: `save-${d}`, accountId: "a2" }),
    ]);
    expect(next(confirmed(history, "2026-12-21"), history, "2026-12-21")).toEqual([
      "2027-01-01",
      300_000,
    ]);
  });

  it("7. still expects payday when an expense claim lands mid-cycle", () => {
    const history = [...fortnights.map((d) => pay(d)), pay("2026-12-11", 4500)];
    expect(next(confirmed(history, "2026-12-21"), history, "2026-12-21")).toEqual([
      "2027-01-01",
      250_000,
    ]);
  });
});

describe("shapes", () => {
  it("two billers in one category are both paid", () => {
    const history = ["09", "10", "11", "12"].flatMap((m) => [
      row(`2026-${m}-05`, -15_000, "Power Co", { categoryId: "utilities" }),
      row(`2026-${m}-06`, -3000, "Water Co", { categoryId: "utilities" }),
    ]);
    const entries = confirmed(history, "2026-12-20");
    expect(month(entries, history, "2026-12", "2026-12-20")).toMatchObject({
      paidCents: 18_000,
      leftCents: 0,
    });
  });

  it("a bonus inside the latest paycheck does not become the next one", () => {
    const usual = Array.from({ length: 5 }, (_, i) => pay(addDays("2026-10-02", 14 * i), 200_000));
    const history = [...usual, pay("2026-12-11", 900_000)];
    expect(next(confirmed(history, "2026-12-12"), history, "2026-12-12")).toEqual([
      "2026-12-25",
      200_000,
    ]);
  });
});

describe("oracle and answers", () => {
  it("expects the 15th after six paydays on the 1st and 15th", () => {
    const history = ["09-15", "10-01", "10-15", "11-01", "11-15", "12-01"].map((d) =>
      pay(`2026-${d}`, 200_000),
    );
    expect(next(confirmed(history, "2026-12-05"), history, "2026-12-05")).toEqual([
      "2026-12-15",
      200_000,
    ]);
  });

  const MONTHS = ["06", "07", "08", "09", "10", "11", "12"].map((m) => `2026-${m}`);

  it("marks two paid bills that share a category as paid", () => {
    const history = MONTHS.flatMap((m) => [
      row(`${m}-03`, -10_000, "City Power", { categoryId: "utilities" }),
      row(`${m}-10`, -5000, "City Water", { categoryId: "utilities" }),
    ]);
    const bills = confirmed(history, "2026-12-15");
    expect(
      unpaid(
        settle(bills, history, "2026-12-01", "2026-12-31", "2026-12-15"),
        "2026-12-01",
        "2026-12-31",
      ),
    ).toEqual([]);
  });

  it("marks a winter power bill well above the usual as paid", () => {
    const amounts = [6000, 6000, 6500, 7000, 6000, 6500, 11_000];
    const history = MONTHS.map((m, i) => row(`${m}-08`, -(amounts[i] ?? 0), "Volt Co"));
    const bills = confirmed(history.slice(0, -1), "2026-11-20");
    const [due] = settle(bills, history, "2026-12-01", "2026-12-31", "2026-12-15");
    expect(due).toMatchObject({ status: "paid", paidCents: 11_000 });
  });
});
