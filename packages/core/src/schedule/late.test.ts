import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { type ScheduleEntry, settle } from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";
import type { Cadence } from "./types.ts";

const bill = (cadence: Cadence = monthly(3), anchor = "2026-09-03", name = "Northwind") =>
  entry({ name, amountCents: -13_000, anchor, cadence });

const paid = (...dates: string[]) => rows(dates, -13_000, "Northwind");

const view = (
  entries: ScheduleEntry[],
  history: Transaction[],
  from: string,
  to: string,
  today: string,
) => settle(entries, history, from, to, today).map((d) => [d.dueOn, d.status, d.paidCents]);

const autumn = (history: Transaction[], today = "2026-12-22", e = bill()) =>
  view([e], history, "2026-11-01", "2026-12-31", today);

describe("a late payment", () => {
  it("pays November when it arrives 17 days late", () => {
    const history = paid("2026-09-03", "2026-10-03", "2026-11-20");
    expect(autumn(history, "2026-11-21")).toEqual([
      ["2026-11-03", "paid", 13_000],
      ["2026-12-03", "due", 0],
    ]);
  });

  it.each([
    { day: 1, dates: ["2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"], flipsAt: 24 },
    { day: 15, dates: ["2026-08-15", "2026-09-15", "2026-10-15", "2026-11-15"], flipsAt: 24 },
    { day: 31, dates: ["2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"], flipsAt: 23 },
  ])("on day $day pays its own month until the next date is 7 days off", (month) => {
    const [august, september, october, november] = month.dates as [string, string, string, string];
    for (let late = 1; late <= 30; late++) {
      const on = addDays(october, late);
      const history = paid(august, september, on);
      const got = view([bill(monthly(month.day), august)], history, october, november, on);
      const own = [october, "paid", 13_000];
      const next = [november, "paid", 13_000];
      const open = [november, on > november ? "late" : "due", 0];
      expect([late, got]).toEqual([late, late < month.flipsAt ? [own, open] : [next]]);
    }
  });

  it("pays two months that are settled together on one day", () => {
    for (const on of ["2026-11-20", "2026-12-03"]) {
      const history = [
        ...paid("2026-09-03", "2026-10-03", on),
        row(on, -13_000, "Northwind", { id: "second" }),
      ];
      expect(autumn(history).map((d) => d[1])).toEqual(["paid", "paid"]);
    }
  });

  it("takes a skipped month as cleared once the next is paid on time", () => {
    const history = paid("2026-09-03", "2026-10-03", "2026-12-03");
    expect(autumn(history)).toEqual([["2026-12-03", "paid", 13_000]]);
  });

  it("pays the next date from the 7th day before it, and the unpaid one on the 8th", () => {
    const week = paid("2026-09-03", "2026-10-03", "2026-11-26");
    expect(autumn(week)).toEqual([["2026-12-03", "paid", 13_000]]);
    const more = paid("2026-09-03", "2026-10-03", "2026-11-25");
    expect(autumn(more).map((d) => d[1])).toEqual(["paid", "late"]);
  });

  it("adds up parts", () => {
    const halves = [
      ...paid("2026-09-03", "2026-10-03"),
      ...rows(["2026-11-18", "2026-11-22"], -6_500, "Northwind"),
    ];
    expect(autumn(halves)[0]).toEqual(["2026-11-03", "paid", 13_000]);
  });

  it("does not add a second payment to a month already paid", () => {
    const varying = { ...bill(), amountVaries: true };
    const history = [
      ...paid("2026-09-03", "2026-10-03", "2026-11-03"),
      row("2026-11-22", -9_000, "Northwind"),
    ];
    expect(autumn(history, "2026-12-22", varying)).toEqual([
      ["2026-11-03", "paid", 13_000],
      ["2026-12-03", "paid", 9_000],
    ]);
  });

  it("does not reach a date from before the entry was known", () => {
    const e = bill(monthly(15), "2026-12-15");
    expect(view([e], paid("2026-12-03"), "2026-11-01", "2026-12-31", "2026-12-22")).toEqual([
      ["2026-12-15", "paid", 13_000],
    ]);
  });

  it("leaves someone who always pays 10 days early on the month they paid", () => {
    const e = bill(monthly(15), "2026-12-15");
    const history = paid("2026-09-05", "2026-10-05", "2026-11-05", "2026-12-05");
    expect(view([e], history, "2026-09-01", "2026-12-31", "2026-12-22")).toEqual(
      ["09", "10", "11", "12"].map((m) => [`2026-${m}-15`, "paid", 13_000]),
    );
  });

  it("gives November and December the same answers asked apart or together", () => {
    const history = paid("2026-09-03", "2026-10-03", "2026-11-20", "2026-12-18");
    const ask = (from: string, to: string) => view([bill()], history, from, to, "2026-12-22");
    expect([...ask("2026-11-01", "2026-11-30"), ...ask("2026-12-01", "2026-12-31")]).toEqual(
      autumn(history),
    );
    expect(autumn(history).map((d) => d[1])).toEqual(["paid", "paid"]);
  });
});

describe("other cadences paid late", () => {
  const statuses = (e: ScheduleEntry, history: Transaction[], from: string, to: string) =>
    view([e], history, from, to, "2026-12-22").map((d) => [d[0], d[1]]);

  it("pays a weekly date 4 days before the next, and the next from the 3rd day", () => {
    const e = bill({ every: "week", interval: 1 }, "2026-12-01");
    const late = (on: string) =>
      statuses(e, paid("2026-12-01", on), "2026-12-08", "2026-12-15").map((d) => d[1]);
    expect(late("2026-12-11")).toEqual(["paid", "late"]);
    expect(late("2026-12-12")).toEqual(["paid"]);
  });

  it("pays an every 4 weeks date up to 20 days late", () => {
    const e = bill({ every: "week", interval: 4 }, "2026-09-10");
    const history = paid("2026-09-10", "2026-10-28");
    expect(statuses(e, history, "2026-10-01", "2026-11-30")).toEqual([
      ["2026-10-08", "paid"],
      ["2026-11-05", "late"],
    ]);
  });

  it("pays a quarter 60 days late", () => {
    const e = bill({ every: "month", interval: 3, day: 3 }, "2026-03-03");
    const history = paid("2026-03-03", "2026-06-03", "2026-11-02");
    expect(statuses(e, history, "2026-09-01", "2026-12-31")).toEqual([
      ["2026-09-03", "paid"],
      ["2026-12-03", "late"],
    ]);
  });

  it("pays a year months late, whatever else is in the history", () => {
    const e = bill({ every: "month", interval: 12, day: 3 }, "2025-12-03");
    expect(statuses(e, paid("2026-07-20"), "2025-12-01", "2026-12-31")).toEqual([
      ["2025-12-03", "paid"],
      ["2026-12-03", "late"],
    ]);
  });
});

describe("pay", () => {
  it("takes a pay date 17 days back, never one more than 3 days ahead", () => {
    const e = entry({ amountCents: 200_000, anchor: "2026-10-03", cadence: monthly(3) });
    const history = rows(["2026-10-03", "2026-11-20"], 200_000, "Northwind");
    expect(view([e], history, "2026-11-01", "2026-12-31", "2026-12-22")).toEqual([
      ["2026-11-03", "paid", 200_000],
      ["2026-12-03", "late", 0],
    ]);
  });
});

describe("two entries at one payee", () => {
  const small = entry({
    id: "small",
    name: "Orchard",
    amountCents: -1_000,
    anchor: "2026-10-03",
    cadence: monthly(3),
  });
  const large = entry({
    id: "large",
    name: "Orchard",
    amountCents: -3_000,
    anchor: "2026-10-20",
    cadence: monthly(20),
  });

  it("gives each its own late payment", () => {
    const history = [
      row("2026-10-03", -1_000, "Orchard"),
      row("2026-10-20", -3_000, "Orchard"),
      row("2026-11-18", -1_000, "Orchard"),
      row("2026-12-05", -3_000, "Orchard"),
    ];
    const dues = settle([small, large], history, "2026-11-01", "2026-11-30", "2026-12-22");
    expect(dues.map((d) => [d.entryId, d.status])).toEqual([
      ["small", "paid"],
      ["large", "paid"],
    ]);
  });
});
