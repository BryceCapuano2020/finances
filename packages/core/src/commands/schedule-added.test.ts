import { describe, expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { category, line } from "../insights/testkit.ts";
import { type ScheduleEntry, scheduleView, settle } from "../schedule/index.ts";
import { row } from "../testkit/schedule.ts";
import { planView } from "../views/plan.ts";
import type { SaveSchedule } from "./schedule.ts";
import { asAdded } from "./schedule-added.ts";
import { decided, withFields } from "./schedule-apply.ts";

const TODAY = "2030-02-01";

const monthly = (day: number | "last", interval = 1) => ({ every: "month", interval, day });
const weekly = (interval: number) => ({ every: "week", interval });

const fresh = {
  id: "manual:1",
  create: true,
  kind: "bill",
  name: "City Power",
  amountCents: -9_000,
  cadence: monthly(5),
  anchor: "2027-01-05",
};

const added = (over: object, today = TODAY, paid: ReturnType<typeof row>[] = []) => {
  const item = { ...fresh, ...over };
  const found = asAdded({ entries: [item], today }, [], paid) as SaveSchedule;
  const [saved] = found.entries;
  const blank = { payees: [item.name], endsOn: null, amountFrom: null, dismissedEdits: [] };
  return { ...blank, ...saved, state: "confirmed" } as unknown as ScheduleEntry;
};

const owed = (entry: ScheduleEntry, today = TODAY) =>
  settle([entry], [], "2000-01-01", "2034-12-31", today).map((d) => [d.dueOn, d.status]);

describe("a new entry with an old first date and no payment", () => {
  it.each([
    ["monthly", monthly(5), "2027-01-05", "2030-02-05"],
    ["due today", monthly(1), "2027-01-01", "2030-02-01"],
    ["the last day", monthly("last"), "2027-01-31", "2030-02-28"],
    ["the 31st in a short month", monthly(31), "2027-01-31", "2030-02-28"],
    ["quarterly", monthly(15, 3), "2027-01-15", "2030-04-15"],
    ["quarterly on a month end", monthly("last", 3), "2027-02-28", "2030-02-28"],
    ["yearly", monthly(9, 12), "2027-03-09", "2030-03-09"],
    ["yearly on a leap day", monthly(29, 12), "2024-02-29", "2030-02-28"],
    ["weekly", weekly(1), "2027-01-01", "2030-02-01"],
    ["every 4 weeks", weekly(4), "2029-01-01", "2030-02-25"],
    ["twice a month", { every: "half-month", days: [15, "last"] }, "2027-01-15", "2030-02-15"],
  ])("counts from its next date when %s", (_, cadence, anchor, next) => {
    expect(owed(added({ cadence, anchor }))[0]).toEqual([next, "due"]);
  });

  it("finds the leap day in a leap year", () => {
    const entry = added({ cadence: monthly(29, 12), anchor: "2024-02-29" }, "2032-02-01");
    expect(owed(entry, "2032-02-01")[0]).toEqual(["2032-02-29", "due"]);
  });

  it("does the same for a paycheck", () => {
    const entry = added({ kind: "paycheck", amountCents: 100_000 });
    expect(owed(entry)[0]).toEqual(["2030-02-05", "due"]);
  });

  it("keeps the typed date and counts from the day it was added", () => {
    expect(added({})).toMatchObject({ anchor: "2027-01-05", countsFrom: TODAY });
  });

  it.each(["2030-01-05", "2030-01-01", "2032-06-05"])(
    "counts from %s, the first date",
    (anchor) => {
      const entry = added({ anchor, cadence: monthly(Number(anchor.slice(8))) });
      expect(entry.anchor).toBe(anchor);
      expect(entry.countsFrom).toBeUndefined();
    },
  );

  it("counts from the first date when the entry is added already ended", () => {
    expect(added({ endsOn: "2029-06-30" }).countsFrom).toBeUndefined();
  });

  it("counts from the first date when a payment matches", () => {
    const paid = [row("2029-03-05", -9_000, "City Power")];
    expect(added({}, TODAY, paid).countsFrom).toBeUndefined();
  });

  it("is not moved by money of the other sign or a later day", () => {
    const paid = [row("2029-03-05", 9_000, "City Power"), row("2030-03-05", -9_000, "City Power")];
    expect(added({}, TODAY, paid).countsFrom).toBe(TODAY);
  });

  it("never takes the date a caller sends", () => {
    expect(added({ anchor: "2030-01-05", countsFrom: "2031-01-01" }).countsFrom).toBeUndefined();
    expect(added({ countsFrom: "2031-01-01" }).countsFrom).toBe(TODAY);
  });

  it("leaves an edit and bad input as they came", () => {
    const edit = { entries: [{ id: "e1", create: false, anchor: "2027-01-05" }], today: TODAY };
    expect(asAdded(edit, [], [])).toMatchObject(edit);
    const bad = { entries: [{ ...fresh, name: 5 }], today: TODAY };
    expect(asAdded(bad, [], [])).toBe(bad);
  });
});

const shown = (entry: ScheduleEntry) => {
  const range = { from: "2030-01-01", to: "2030-12-31" };
  const { rows, edits } = scheduleView([entry], [], range, TODAY);
  const [at] = rows.bills;
  return { nextDue: at?.nextDue, status: at?.status, edits };
};

describe("a new entry with an old first date that has not ended yet", () => {
  it.each([
    ["ends later", "2030-12-31", "2030-02-05", "due"],
    ["ends on the next due date", "2030-02-05", "2030-02-05", "due"],
    ["ends before the next due date", "2030-02-04", null, null],
    ["ends today", TODAY, null, "ended"],
  ])("owes nothing from before today when it %s", (_, endsOn, nextDue, status) => {
    const entry = added({ endsOn });
    expect(entry.countsFrom).toBe(TODAY);
    expect(shown(entry)).toEqual({ nextDue, status, edits: [] });
  });

  it("owes today's date when it ends today", () => {
    const entry = added({ anchor: "2027-01-01", cadence: monthly(1), endsOn: TODAY });
    expect(owed(entry)).toEqual([[TODAY, "due"]]);
  });

  it("counts from the first date when it ended yesterday", () => {
    expect(added({ endsOn: "2030-01-31" }).countsFrom).toBeUndefined();
  });
});

describe("the Budget view with an old-dated bill that ends later", () => {
  it("plans the line's amount, and the total and row follow it", () => {
    const bill = added(
      { amountCents: -4_300, categoryId: "power", endsOn: "2030-12-31", anchor: "2029-09-05" },
      "2030-02-20",
    );
    const snapshot: Snapshot = {
      asOf: "2030-02-20",
      accounts: [],
      categories: [category({ id: "power", variability: "fixed" })],
      transactions: [],
      budget: [line({ categoryId: "power", plannedCents: 1_000, month: "2030-02" })],
      recurring: [],
      rules: [],
      holdings: [],
      schedule: [bill],
    };
    const view = planView(snapshot, "2030-02", { today: "2030-02-20" });
    const [power] = view.sections.flatMap((s) => s.rows);
    expect(power).toMatchObject({ id: "power", planCents: 1_000 });
    expect(view.top.plannedCents).toBe(1_000);
  });
});

const ENDED_AT_ONCE = [
  ["weekly", weekly(1), "2029-10-03"],
  ["weekly due today", weekly(1), "2029-12-07"],
  ["every 2 weeks", weekly(2), "2029-10-03"],
  ["quarterly on a month end", monthly("last", 3), "2028-10-31"],
  ["yearly on a month end", monthly("last", 12), "2027-01-31"],
  ["yearly on a leap day", monthly(29, 12), "2024-02-29"],
  ["monthly", monthly(5), "2027-01-05"],
  ["twice a month", { every: "half-month", days: [15, "last"] }, "2027-01-15"],
] as const;

describe("ending a new entry with an old first date at once", () => {
  it.each(ENDED_AT_ONCE)("ends today and owes nothing when %s", (_, cadence, anchor) => {
    for (const today of [TODAY, "2030-02-28", "2030-05-01"]) {
      const entry = added({ cadence, anchor }, today);
      const ended = decided(entry, { id: entry.id, decision: "end" }, today);
      expect(ended.endsOn).toBe(today);
      expect(owed(ended, today).filter(([date]) => date !== today)).toEqual([]);
    }
  });
});

describe("every rhythm over the turn of a month", () => {
  it.each([
    [weekly(1), "2029-11-01", "2030-01-31", ["2030-01-31", "2030-02-07"]],
    [weekly(1), "2029-11-01", "2030-02-01", ["2030-02-07", "2030-02-14"]],
    [weekly(2), "2029-11-01", "2030-02-01", ["2030-02-07", "2030-02-21"]],
    [weekly(4), "2029-10-04", "2030-02-01", ["2030-02-21", "2030-03-21"]],
    [monthly(1), "2029-11-01", "2030-01-31", ["2030-02-01", "2030-03-01"]],
    [monthly("last"), "2029-10-31", "2030-02-01", ["2030-02-28", "2030-03-31"]],
    [monthly(31, 2), "2029-07-31", "2030-02-01", ["2030-03-31", "2030-05-31"]],
    [monthly(1, 3), "2029-05-01", "2030-01-31", ["2030-02-01", "2030-05-01"]],
    [monthly(31, 6), "2028-07-31", "2030-02-01", ["2030-07-31", "2031-01-31"]],
    [monthly(29, 12), "2024-02-29", "2032-03-01", ["2033-02-28", "2034-02-28"]],
    [
      { every: "half-month", days: [15, "last"] },
      "2029-11-15",
      "2030-02-01",
      ["2030-02-15", "2030-02-28"],
    ],
  ])("owes the next dates of %j from %s on %s", (cadence, anchor, today, next) => {
    const dates = owed(added({ cadence, anchor }, today), today).map(([date]) => date);
    expect(dates.slice(0, 2)).toEqual(next);
  });
});

describe("editing the first date of an entry that counts from a later day", () => {
  const entry = () => added({});
  const moved = (anchor: string) => withFields(entry(), "manual:1", { anchor }, TODAY);

  it.each(["2026-06-05", "2028-03-05", "2030-01-31"])("keeps the day after %s", (anchor) => {
    expect(moved(anchor).countsFrom).toBe(TODAY);
    expect(owed(moved(anchor)).every(([date]) => (date as string) >= TODAY)).toBe(true);
  });

  it.each([
    [TODAY, "2030-02-05"],
    ["2030-03-05", "2030-03-05"],
  ])("drops it for %s", (anchor, first) => {
    expect(moved(anchor).countsFrom).toBeNull();
    expect(owed(moved(anchor))[0]?.[0]).toBe(first);
  });

  it("keeps it through an edit of the amount", () => {
    const repriced = withFields(entry(), "manual:1", { amountCents: -9_500 }, TODAY);
    expect(repriced.countsFrom).toBe(TODAY);
  });
});
