import { describe, expect, it } from "vitest";
import { HOUSEHOLD_TODAY, household, householdCategories } from "./household.ts";
import { suggest } from "./index.ts";
import { rows } from "./testkit.ts";

const found = (history = household()) => suggest(history, [], HOUSEHOLD_TODAY, householdCategories);
const named = (name: string) => found().filter((e) => e.name.toLowerCase().startsWith(name));
const monthly = (day: number | "last") => ({ every: "month", interval: 1, day });

describe("a year of one household", () => {
  it("lists real bills and pay, and nothing else", () => {
    expect(
      found()
        .map((e) => [e.name.toLowerCase(), e.strength])
        .sort(),
    ).toEqual([
      ["arbor auto cover", expect.any(String)],
      ["chatterbox", "weak"],
      ["crestline lending", "weak"],
      ["dana reyes", "strong"],
      ["draftkit", expect.any(String)],
      ["fiberline", "weak"],
      ["harbor mutual", "weak"],
      ["ironleaf gym", "strong"],
      ["northwind technology", "strong"],
      ["parley chat", "strong"],
      ["pulse fitness", "strong"],
      ["ridgeline power", "strong"],
    ]);
  });

  it("finds one paycheck under three names, at the latest regular amount", () => {
    expect(named("northwind")).toMatchObject([
      {
        kind: "paycheck",
        amountCents: 230_500,
        amountVaries: false,
        cadence: { every: "week", interval: 2 },
        anchor: "2031-03-21",
      },
    ]);
  });

  it.each([
    ["dana reyes", "bill", -120_000, monthly("last"), "2031-03-31"],
    ["pulse fitness", "subscription", -4_595, monthly(27), "2031-03-27"],
    ["ironleaf gym", "subscription", -3_900, monthly(7), "2031-04-07"],
    ["parley chat", "subscription", -2_000, monthly(12), "2031-04-12"],
    ["crestline lending", "bill", -18_500, monthly(3), "2031-04-03"],
    ["fiberline", "bill", -6_500, monthly(26), "2031-02-26"],
  ])("reads %s", (name, kind, amountCents, cadence, anchor) => {
    expect(named(name)).toMatchObject([{ kind, amountCents, cadence, anchor }]);
  });

  it("reads a power bill that varies and drifts", () => {
    const [power] = named("ridgeline");
    expect(power).toMatchObject({ kind: "bill", amountVaries: true });
    expect(power?.cadence).toMatchObject({ every: "month", interval: 1 });
    expect(power?.anchor.slice(0, 7)).toBe("2031-03");
    expect(Number(power?.anchor.slice(8))).toBeGreaterThanOrEqual(21);
    expect(Number(power?.anchor.slice(8))).toBeLessThanOrEqual(24);
  });

  it("lists one insurance charge without guessing when it comes again", () => {
    expect(named("harbor")).toMatchObject([
      { kind: "bill", cadence: { every: "unknown" }, anchor: "2030-09-18" },
    ]);
  });

  it("lists a subscription whose price went irregular at what it costs now", () => {
    expect(named("draftkit")).toMatchObject([
      { amountCents: -11_000, amountVaries: true, cadence: monthly(1), anchor: "2031-04-01" },
    ]);
  });

  it("keeps two subscriptions of one category side by side", () => {
    expect(named("chatterbox")).toMatchObject([
      { amountCents: -1_800, cadence: monthly(10), anchor: "2031-04-10", strength: "weak" },
    ]);
    expect(named("draftkit")).toHaveLength(1);
  });

  it("names rent after whoever is paid now when the price barely moved", () => {
    const rent = { categoryId: "rent" };
    const history = [
      ...rows(
        ["2030-06-01", "2030-07-01", "2030-08-01", "2030-09-01", "2030-10-01"],
        -128_000,
        "Old Place",
        rent,
      ),
      ...rows(
        ["2030-11-01", "2030-12-01", "2031-01-01", "2031-02-01", "2031-03-01"],
        -120_000,
        "New Place",
        rent,
      ),
    ];
    expect(found(history).map((e) => e.name)).toEqual(["New Place"]);
  });

  it("keeps a stopped subscription beside one that started since", () => {
    const software = { categoryId: "software" };
    const history = [
      ...rows(
        ["2030-10-01", "2030-11-01", "2030-12-01", "2031-01-01"],
        -1_800,
        "Old Tool",
        software,
      ),
      ...rows(["2031-01-05", "2031-02-05", "2031-03-05"], -900, "New Tool", software),
    ];
    expect(
      found(history)
        .map((e) => e.name)
        .sort(),
    ).toEqual(["New Tool", "Old Tool"]);
  });

  it("counts a bank text that ends in SUB as evidence", () => {
    const uncategorized = household().map((t) =>
      t.categoryId === "software" ? { ...t, categoryId: null } : t,
    );
    expect(found(uncategorized).map((e) => e.name)).toContain("Draftkit");
  });

  it("reads a twice yearly premium beside a one-off", () => {
    expect(named("arbor")).toMatchObject([{ cadence: { every: "month", interval: 6 } }]);
    expect(named("arbor")[0]?.anchor.slice(0, 7)).toBe("2031-04");
  });

  it("reads a gym charged twice in its first month", () => {
    const twice = household().flatMap((t) =>
      t.amountCents === -9_190
        ? [
            { ...t, amountCents: -4_595 },
            { ...t, id: "again", amountCents: -4_595 },
          ]
        : [t],
    );
    expect(found(twice).filter((e) => e.name === "Pulse Fitness")).toMatchObject([
      { amountCents: -4_595, cadence: monthly(27), strength: "strong" },
    ]);
  });

  it("drops an old rent once a newer one has taken over", () => {
    const rent = { categoryId: "rent" };
    const history = [
      ...rows(
        ["2030-09-01", "2030-10-01", "2030-11-01", "2030-12-01"],
        -142_000,
        "Old Place",
        rent,
      ),
      ...rows(["2031-01-01", "2031-02-01", "2031-03-01"], -120_000, "New Place", rent),
    ];
    expect(found(history).map((e) => e.name)).toEqual(["New Place"]);
  });

  it("keeps a shop membership paid on a steady date four times", () => {
    const dues = rows(
      ["2030-12-08", "2031-01-08", "2031-02-08", "2031-03-08"],
      -1_499,
      "Bazaarly",
      {
        providerCategory: "GENERAL_MERCHANDISE_SUPERSTORES",
      },
    );
    const added = found([...household(), ...dues]);
    expect(added.filter((e) => e.name === "Bazaarly")).toMatchObject([
      { amountCents: -1_499, cadence: monthly(8), strength: "strong" },
    ]);
  });
});
