import { describe, expect, it } from "vitest";
import { type ScheduleEntry, settle } from "../schedule/index.ts";
import { row } from "../testkit/schedule.ts";
import type { SaveSchedule } from "./schedule.ts";
import { asAdded } from "./schedule-added.ts";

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
  return { payees: [item.name], endsOn: null, ...saved, state: "confirmed" } as ScheduleEntry;
};

const owed = (entry: ScheduleEntry, today = TODAY) =>
  settle([entry], [], "2000-01-01", "2033-12-31", today).map((d) => [d.dueOn, d.status]);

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

  it("stores a first date that is not ahead, so End still means today", () => {
    expect(added({}).anchor).toBe("2030-01-06");
  });

  it.each(["2030-01-05", "2030-01-01", "2032-06-05"])("keeps %s", (anchor) => {
    expect(added({ anchor, cadence: monthly(Number(anchor.slice(8))) }).anchor).toBe(anchor);
  });

  it("keeps the typed date when the entry is added already ended", () => {
    expect(added({ endsOn: "2029-06-30" }).anchor).toBe("2027-01-05");
  });

  it("keeps the typed date when a payment matches", () => {
    const paid = [row("2029-03-05", -9_000, "City Power")];
    expect(added({}, TODAY, paid).anchor).toBe("2027-01-05");
  });

  it("is not moved by money of the other sign or a later day", () => {
    const paid = [row("2029-03-05", 9_000, "City Power"), row("2030-03-05", -9_000, "City Power")];
    expect(added({}, TODAY, paid).anchor).toBe("2030-01-06");
  });

  it("leaves an edit and bad input as they came", () => {
    const edit = { entries: [{ id: "e1", create: false, anchor: "2027-01-05" }], today: TODAY };
    expect(asAdded(edit, [], [])).toMatchObject(edit);
    const bad = { entries: [{ ...fresh, name: 5 }], today: TODAY };
    expect(asAdded(bad, [], [])).toBe(bad);
  });
});
