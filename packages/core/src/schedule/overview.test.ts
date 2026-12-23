import { describe, expect, it } from "vitest";
import { beforeNextPaycheck, entryStatuses, yearlyEntryCents } from "./overview.ts";
import { entry, monthly, row } from "./testkit.ts";
import type { Cadence } from "./types.ts";

const TODAY = "2030-03-10";
const bill = entry({
  name: "City Power",
  amountCents: -9_000,
  anchor: "2030-01-05",
  cadence: monthly(5),
});
const pay = entry({
  name: "Employer",
  amountCents: 200_000,
  anchor: "2030-01-15",
  cadence: monthly(15),
});

describe("yearlyEntryCents", () => {
  it.each<[Cadence, number]>([
    [{ every: "week", interval: 1 }, -52_000],
    [{ every: "week", interval: 2 }, -26_000],
    [{ every: "week", interval: 4 }, -13_000],
    [{ every: "month", interval: 3, day: 1 }, -4_000],
    [{ every: "half-month", days: [1, 15] }, -24_000],
  ])("counts %j", (cadence, cents) => {
    expect(yearlyEntryCents({ amountCents: -1_000, cadence })).toBe(cents);
  });
});

const entryStatus = (of: typeof bill, rows: Parameters<typeof entryStatuses>[1]) =>
  entryStatuses([of], rows, TODAY).get(of.id);

describe("entryStatuses", () => {
  it("shows the oldest late date", () => {
    expect(entryStatus(bill, [])).toEqual({ nextDue: "2030-01-05", status: "late" });
  });

  it("shows the oldest late date when more than one is late", () => {
    const paid = [row("2030-01-05", -9_000, "City Power")];
    expect(entryStatus(bill, paid)).toEqual({ nextDue: "2030-02-05", status: "late" });
    const march = { from: "2030-02-01", to: "2030-03-31" };
    const next = entryStatuses([bill], paid, TODAY, march).get(bill.id);
    expect(next).toEqual({ nextDue: "2030-02-05", status: "late" });
  });

  it("moves on once it is paid", () => {
    const dates = ["2030-01-05", "2030-02-05", "2030-03-05"];
    const paid = dates.map((date) => row(date, -9_000, "City Power"));
    expect(entryStatus(bill, paid)).toEqual({
      nextDue: "2030-04-05",
      status: "due",
    });
  });

  it("has a next date and no status for a weak suggestion", () => {
    const weak = { ...bill, state: "suggested", strength: "weak" } as const;
    expect(entryStatus(weak, [])).toEqual({ nextDue: "2030-04-05", status: null });
  });

  it("has neither once ended", () => {
    const ended = { ...bill, endsOn: "2030-01-31" };
    const paid = [row("2030-01-05", -9_000, "City Power")];
    expect(entryStatus(ended, paid)).toEqual({ nextDue: null, status: null });
  });
});

it("never names a date before the first one", () => {
  const later = { ...bill, anchor: "2032-03-05" };
  const next = entryStatuses([later], [], TODAY).get(later.id);
  expect(next).toEqual({ nextDue: "2032-03-05", status: null });
  const january = { from: "2030-01-01", to: "2030-01-31" };
  const starting = { ...bill, anchor: "2030-04-05" };
  expect(entryStatuses([starting], [], TODAY, january).size).toBe(0);
});

describe("beforeNextPaycheck", () => {
  it("adds up what is unpaid before payday", () => {
    const found = beforeNextPaycheck([bill, pay], [], TODAY);
    expect(found.paycheck?.dueOn).toBe("2030-03-15");
    expect(found.unpaid.map((d) => d.dueOn)).toEqual(["2030-03-05"]);
    expect(found.totalCents).toBe(9_000);
  });

  it("is empty with no paycheck to count towards", () => {
    expect(beforeNextPaycheck([bill], [], TODAY)).toEqual({
      paycheck: null,
      unpaid: [],
      totalCents: 0,
    });
  });
});
