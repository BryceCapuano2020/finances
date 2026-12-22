import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { holds } from "../testkit/snapshot.ts";
import { settle } from "./index.ts";
import { entry, monthly, row, rows } from "./testkit.ts";
import type { Cadence, ScheduleEntry } from "./types.ts";

const PAY = 200_000;

const job = (cadence: Cadence, anchor = "2026-11-03") =>
  entry({ name: "Acme", amountCents: PAY, anchor, cadence });

const fortnightly = job({ every: "week", interval: 2 });
const onThe3rd = job(monthly(3));

const pays = (e: ScheduleEntry, dates: string[], today: string, cents = PAY) =>
  settle([e], rows(dates, cents, "Acme"), "2026-11-01", "2026-12-03", today).map((d) => [
    d.dueOn,
    d.status,
    d.paidCents,
  ]);

describe("pay that arrives well off its date", () => {
  it("settles the next payday when it is 7 days or less ahead", () => {
    expect(pays(fortnightly, ["2026-11-12"], "2026-11-14")).toEqual([
      ["2026-11-17", "paid", PAY],
      ["2026-12-01", "due", 0],
    ]);
  });

  it("settles the missed payday once the next one is paid on its date", () => {
    expect(pays(fortnightly, ["2026-11-12", "2026-11-17"], "2026-11-18")).toEqual([
      ["2026-11-03", "paid", PAY],
      ["2026-11-17", "paid", PAY],
      ["2026-12-01", "due", 0],
    ]);
  });

  it("settles the missed payday when the next is more than 7 days ahead", () => {
    expect(pays(fortnightly, ["2026-11-09"], "2026-11-10")[0]).toEqual(["2026-11-03", "paid", PAY]);
  });

  it("settles the missed payday when it lands exactly halfway", () => {
    expect(
      pays(fortnightly, ["2026-11-10"], "2026-11-11").map(([dueOn, status]) => [dueOn, status]),
    ).toEqual([
      ["2026-11-03", "paid"],
      ["2026-11-17", "due"],
      ["2026-12-01", "due"],
    ]);
  });

  it("settles a monthly payday 22 days late", () => {
    expect(pays(onThe3rd, ["2026-11-25"], "2026-11-26")[0]).toEqual(["2026-11-03", "paid", PAY]);
  });

  it("settles a monthly payday 7 days ahead of the next one as the next", () => {
    expect(pays(onThe3rd, ["2026-11-27"], "2026-11-28")).toEqual([["2026-12-03", "paid", PAY]]);
  });

  it("settles nothing with a bonus", () => {
    expect(pays(onThe3rd, ["2026-11-27"], "2026-11-28", 500_000)).toEqual([
      ["2026-11-03", "late", 0],
      ["2026-12-03", "due", 0],
    ]);
  });

  it.each([
    ["a fortnight", fortnightly, "2026-11-10", "2026-11-17"],
    ["a month", onThe3rd, "2026-11-27", "2026-12-03"],
  ])("takes a second deposit in %s as extra, not the next payday", (_, e, second, next) => {
    const due = pays(e, ["2026-11-03", second], addDays(second, 1)).find((d) => d[0] === next);
    expect(due).toEqual([next, "due", 0]);
  });

  it("gives the same statuses asked for a month or a longer range", () => {
    const day = fc.integer({ min: 0, max: 150 }).map((n) => addDays("2026-08-01", n));
    const household = fc.record({
      cadence: fc.constantFrom<Cadence>(
        { every: "week", interval: 1 },
        { every: "week", interval: 2 },
        monthly(3),
        { every: "half-month", days: [1, 15] },
      ),
      deposits: fc.array(fc.record({ date: day, cents: fc.constantFrom(PAY, 180_000, 500_000) }), {
        maxLength: 14,
      }),
    });
    holds(household, ({ cadence, deposits }) => {
      const history = deposits.map((d, i) => row(d.date, d.cents, "Acme", { id: `t${i}` }));
      const ask = (from: string, to: string) =>
        settle([job(cadence, "2026-08-03")], history, from, to, "2026-12-22");
      const wide = ask("2026-08-01", "2027-01-31");
      expect(ask("2026-11-01", "2026-11-30")).toEqual(
        wide.filter((d) => d.dueOn >= "2026-11-01" && d.dueOn <= "2026-11-30"),
      );
    });
  });
});
