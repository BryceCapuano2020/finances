import { describe, expect, it } from "vitest";
import { proposeEdits, settle, suggest } from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";

const TODAY = "2026-12-21";

describe("two entries at one payer", () => {
  const every2 = { every: "week", interval: 2 } as const;
  const pay = (name: string, amountCents: number) =>
    entry({ name, payees: ["Acme Payroll"], amountCents, anchor: "2026-12-04", cadence: every2 });

  it.each([
    ["different amounts", 300_000],
    ["the same amount", 200_000],
  ])("gives each its own deposit on one day, with %s", (_, second) => {
    const deposits = [
      row("2026-12-04", 200_000, "Acme Payroll", { id: "first" }),
      row("2026-12-04", second, "Acme Payroll", { id: "second" }),
    ];
    const dues = settle(
      [pay("A", 200_000), pay("B", second)],
      deposits,
      "2026-12-04",
      "2026-12-04",
      TODAY,
    );
    expect(dues.map((d) => [d.entryId, d.status, d.paidCents])).toEqual([
      ["A", "paid", 200_000],
      ["B", "paid", second],
    ]);
  });
});

describe("an ended entry at the payee", () => {
  it("no longer shares it, so a new price still pays", () => {
    const old = entry({
      name: "Old plan",
      payees: ["Streambox"],
      amountCents: -800,
      anchor: "2026-05-20",
      cadence: monthly(20),
      endsOn: "2026-05-20",
    });
    const current = entry({
      name: "Streambox",
      amountCents: -2000,
      anchor: "2026-12-09",
      cadence: monthly(9),
    });
    const paid = rows(["2026-12-09"], -2600, "Streambox");
    expect(settle([old, current], paid, "2026-12-01", "2026-12-31", TODAY)).toMatchObject([
      { entryId: "Streambox", status: "paid", paidCents: 2600 },
    ]);
  });
});

describe("a price change on one of two charges at a shop", () => {
  it("is not offered again when the owner dismissed it", () => {
    const small = entry({
      name: "Storage",
      payees: ["Orchard"],
      amountCents: -300,
      anchor: "2026-07-05",
      cadence: monthly(5),
    });
    const dismissed = entry({
      name: "Music",
      payees: ["Orchard"],
      amountCents: -1500,
      anchor: "2026-07-20",
      cadence: monthly(20),
      state: "dismissed",
    });
    const history = [
      ...rows(["2026-07-05", "2026-08-05", "2026-09-05", "2026-10-05"], -300, "Orchard"),
      ...rows(["2026-11-05", "2026-12-05"], -300, "Orchard"),
      ...rows(["2026-07-20", "2026-08-20", "2026-09-20"], -1500, "Orchard"),
      ...rows(["2026-10-20", "2026-11-20", "2026-12-20"], -2200, "Orchard"),
    ];
    expect(suggest(history, [small, dismissed], TODAY)).toEqual([]);
  });
});

describe("a renamed payee", () => {
  const gym = entry({
    name: "Iron Gym",
    amountCents: -5000,
    anchor: "2026-07-05",
    cadence: monthly(5),
  });
  const paid = rows(["2026-07-05", "2026-08-05", "2026-09-05"], -5000, "Iron Gym");

  it.each(["confirmed", "dismissed"] as const)("is never the payee of a %s entry", (state) => {
    const fiber = entry({
      name: "Fiber Net",
      amountCents: -5200,
      anchor: "2026-07-06",
      cadence: monthly(6),
      state,
    });
    const history = [
      ...paid,
      ...rows(["2026-10-06", "2026-11-06", "2026-12-06"], -5200, "Fiber Net"),
    ];
    const edits = proposeEdits([gym, fiber], history, TODAY);
    expect(edits.filter((e) => e.reason === "payee")).toEqual([]);
  });

  it("is the one that repeats, not the latest similar charge", () => {
    const history = [
      ...paid,
      ...rows(["2026-10-05", "2026-11-05", "2026-12-05"], -5000, "Peak Fitness"),
      ...rows(["2026-12-07"], -5100, "Bistro Nine"),
    ];
    expect(proposeEdits([gym], history, TODAY)).toEqual([
      { entryId: gym.id, reason: "payee", payee: "Peak Fitness" },
    ]);
    expect(suggest(history, [gym], TODAY).map((e) => e.name)).toEqual(["Peak Fitness"]);
  });
});
