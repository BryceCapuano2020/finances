import { type ScheduleRow, scheduleView } from "@finances/core";
import { describe, expect, it } from "vitest";
import { entry, monthly, row, rows } from "../../../../packages/core/src/testkit/schedule.ts";
import { dateText } from "./scheduleText.ts";

const TODAY = "2030-12-10";

const only = (owned: ScheduleRow["entry"], paid: ReturnType<typeof rows> = []) => {
  const range = { from: TODAY, to: TODAY };
  const found = scheduleView([owned], paid, range, TODAY).rows;
  return [...found.paychecks, ...found.bills, ...found.subscriptions][0] as ScheduleRow;
};

const water = entry({
  name: "Water",
  amountCents: -100,
  anchor: "2030-08-05",
  cadence: monthly(5),
});

describe("the date on a row", () => {
  it("is blank when the payee has gone quiet", () => {
    const paid = rows(["2030-08-05", "2030-09-05", "2030-10-05"], -100, "Water");
    expect(dateText(only(water, paid), TODAY)).toBe("");
  });

  it("is blank for one charge and no rhythm", () => {
    const once = { ...water, state: "suggested" as const, strength: "weak" as const };
    const unknown = { ...once, cadence: { every: "unknown" as const } };
    expect(dateText(only(unknown, [row("2030-12-06", -100, "Water")]), TODAY)).toBe("");
  });

  it("is blank when the entry ends before its next date", () => {
    const ending = { ...water, anchor: "2030-12-05", endsOn: "2030-12-20" };
    const paid = rows(["2030-12-05"], -100, "Water");
    expect(dateText(only(ending, paid), TODAY)).toBe("");
  });

  it("shows a first date more than a year ahead", () => {
    const far = { ...water, anchor: "2033-02-05" };
    expect(dateText(only(far), TODAY)).toBe("Feb 5, 2033");
  });

  it("shows the end of an ended entry and the next date of a running one", () => {
    const ended = { ...water, endsOn: "2030-11-05" };
    expect(dateText(only(ended), TODAY)).toBe("Nov 5");
    const running = { ...water, anchor: "2030-12-12", cadence: monthly(12) };
    expect(dateText(only(running), TODAY)).toBe("Dec 12");
  });
});
