import { describe, expect, it } from "vitest";
import { autoBudget } from "../autobudget/index.ts";
import type { Snapshot } from "../domain.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billsScheduled } from "./calendar.ts";

const holding = (over: Partial<ScheduleEntry>): Snapshot => ({
  asOf: "2030-03-10",
  accounts: [],
  categories: [],
  transactions: [],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  schedule: [
    entry({
      amountCents: -4_300,
      anchor: "2030-01-05",
      cadence: monthly(5),
      categoryId: "car",
      ...over,
    }),
  ],
});

describe("a category with a scheduled bill", () => {
  it.each<[string, Partial<ScheduleEntry>]>([
    ["a confirmed entry", {}],
    ["a strong suggestion", { state: "suggested", strength: "strong" }],
    ["an entry that ends this month", { endsOn: "2030-03-05" }],
    ["an entry that ends later", { endsOn: "2030-06-05" }],
  ])("counts %s", (_, over) => {
    expect([...billsScheduled(holding(over), "2030-03")]).toEqual(["car"]);
  });

  it.each<[string, Partial<ScheduleEntry>]>([
    ["a weak suggestion", { state: "suggested", strength: "weak" }],
    ["a dismissed entry", { state: "dismissed" }],
    ["an entry that ended before the month", { endsOn: "2030-02-05" }],
    ["an entry with no known cadence", { cadence: { every: "unknown" } }],
  ])("leaves out %s", (_, over) => {
    expect([...billsScheduled(holding(over), "2030-03")]).toEqual([]);
  });

  it("is read for the ledger's month when none is given", () => {
    expect([...billsScheduled(holding({ endsOn: "2030-02-05" }))]).toEqual([]);
  });
});

describe("the suggested plan of a fixed category", () => {
  const suggested = (over: Partial<ScheduleEntry>) => {
    const ledger: Snapshot = {
      ...holding(over),
      categories: [
        {
          id: "car",
          name: "Car",
          group: "Home",
          kind: "expense",
          variability: "fixed",
          rollover: false,
          emoji: "",
          disabled: false,
        },
      ],
      transactions: [row("2030-02-17", -1_900, "Corner Garage", { categoryId: "car" })],
    };
    return autoBudget(ledger, "2030-04").map((l) => l.plannedCents);
  };

  it("takes nothing from an entry that ended before the month", () => {
    expect(suggested({ endsOn: "2030-03-05" })).toEqual(suggested({ state: "dismissed" }));
  });

  it("takes the amount of an entry that has not ended", () => {
    expect(suggested({ endsOn: "2030-06-05" })).toEqual([4_300]);
  });
});
