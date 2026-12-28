import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../demo/index.ts";
import type { Snapshot } from "../domain.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { entry, monthly } from "../testkit/schedule.ts";
import { billYearly, subscriptionCosts } from "./subscription-costs.ts";

const TODAY = "2031-12-24";
const yearly = { every: "month", interval: 12, day: 5 } as const;
const sub = (over: Partial<ScheduleEntry> = {}) =>
  entry({
    name: "Tidepool",
    kind: "subscription",
    amountCents: -1200,
    anchor: "2032-01-05",
    cadence: monthly(5),
    ...over,
  });
const costs = (entries: ScheduleEntry[], whole = false) => {
  const snapshot: Snapshot = { ...demoSnapshot(), schedule: entries };
  return subscriptionCosts(snapshot, TODAY, { whole });
};

describe("subscriptionCosts", () => {
  it.each<[string, ScheduleEntry["cadence"], number]>([
    ["weekly", { every: "week", interval: 1 }, 52 * 1200],
    ["monthly", monthly(5), 12 * 1200],
    ["quarterly", { every: "month", interval: 3, day: 5 }, 4 * 1200],
    ["twice a month", { every: "half-month", days: [1, 15] }, 24 * 1200],
  ])("is the present amount times its rhythm for a %s one", (_, cadence, cents) => {
    expect(costs([sub({ cadence })]).rows.get("Tidepool")).toBe(cents);
    expect(costs([sub({ cadence })]).totalCents).toBe(cents);
  });

  it("uses the amount the row shows when it varies", () => {
    expect(costs([sub({ amountVaries: true })]).rows.get("Tidepool")).toBe(14_400);
  });

  it("counts a yearly one in the total without a line of its own", () => {
    const both = costs([sub({ cadence: yearly }), sub({ name: "Harbor" })]);
    expect([...both.rows.keys()]).toEqual(["Harbor"]);
    expect(both.totalCents).toBe(1200 + 14_400);
    expect(costs([sub({ cadence: yearly })]).totalCents).toBe(1200);
  });

  it.each([
    ["a bill", { kind: "bill" }],
    ["an ended one", { endsOn: "2031-11-05" }],
    ["one ending today", { endsOn: TODAY }],
    ["a dismissed one", { state: "dismissed" }],
    ["one with no rhythm", { cadence: { every: "unknown" } }],
  ] as const)("leaves out %s", (_, over) => {
    expect(costs([sub(over)])).toEqual({ rows: new Map(), totalCents: null });
  });

  it("counts a weak suggestion, which is listed under the heading like the others", () => {
    const weak = sub({ state: "suggested", strength: "weak" });
    expect(costs([weak, sub({ name: "Harbor" })]).totalCents).toBe(2 * 14_400);
    expect(costs([weak]).rows.get("Tidepool")).toBe(14_400);
  });

  it("totals the rows as they are shown", () => {
    const two = [
      sub({ amountCents: -1204, cadence: yearly }),
      sub({ name: "Harbor", amountCents: -1204, state: "suggested", strength: "strong" }),
    ];
    expect(costs(two, true).totalCents).toBe(1200 + 14_400);
    expect(costs(two).totalCents).toBe(1204 + 12 * 1204);
  });
});

describe("billYearly", () => {
  const tidepool = sub({ categoryId: "streaming" });
  const of = (entries: ScheduleEntry[], marked = false) =>
    billYearly(
      { ...demoSnapshot(), schedule: entries },
      { categoryId: "streaming", marked, streamIds: ["Tidepool"] },
      TODAY,
    );

  it("keeps a weak suggestion off the bill page", () => {
    expect(of([sub({ categoryId: "streaming", state: "suggested", strength: "weak" })])).toEqual(
      [],
    );
  });

  it("needs no name when the bill is that one subscription", () => {
    expect(of([tidepool])).toEqual([{ id: "Tidepool", name: null, cents: 14_400 }]);
    expect(of([sub()], true)).toEqual([{ id: "Tidepool", name: null, cents: 14_400 }]);
  });

  it("names it when the category bill holds more than the subscription", () => {
    const rent = entry({
      name: "Harbor",
      categoryId: "streaming",
      amountCents: -90_000,
      anchor: "2032-01-01",
    });
    expect(of([rent, tidepool])).toEqual([{ id: "Tidepool", name: "Tidepool", cents: 14_400 }]);
  });

  it("lists the same subscriptions whichever are due in the month", () => {
    const quill = sub({
      name: "Quill",
      categoryId: "streaming",
      cadence: { every: "month", interval: 3, day: 2 },
    });
    expect(of([tidepool, quill]).map((line) => line.name)).toEqual(["Tidepool", "Quill"]);
  });

  it("ignores ended and dismissed entries when deciding on a name", () => {
    const old = sub({ name: "Old", categoryId: "streaming", endsOn: "2030-01-01" });
    const no = sub({ name: "No", categoryId: "streaming", state: "dismissed" });
    expect(of([tidepool, old, no])).toEqual([{ id: "Tidepool", name: null, cents: 14_400 }]);
  });
});
