import { describe, expect, it } from "vitest";
import type { Transaction } from "../domain.ts";
import { scheduleRows } from "./rows.ts";
import { entry, monthly, row, rows } from "./testkit.ts";
import type { ProposedEdit, ScheduleEntry } from "./types.ts";

const TODAY = "2030-12-10";

const groups = (entries: ScheduleEntry[], paid: Transaction[] = [], edits: ProposedEdit[] = []) =>
  scheduleRows(entries, paid, edits, TODAY);

const only = (...args: Parameters<typeof groups>) => {
  const found = groups(...args);
  return [...found.paychecks, ...found.bills, ...found.subscriptions][0];
};

const suggestion = (name: string, strength: "strong" | "weak") =>
  entry({ name, amountCents: -100, anchor: "2030-12-20", state: "suggested", strength });

describe("scheduleRows", () => {
  it("splits by kind, leaves out dismissed, and puts suggestions first and ended last", () => {
    const found = groups([
      entry({ name: "Old", amountCents: -100, anchor: "2030-01-05", endsOn: "2030-06-01" }),
      entry({ name: "Rent", amountCents: -100, anchor: "2030-12-28", cadence: monthly(28) }),
      entry({ name: "Water", amountCents: -100, anchor: "2030-12-12", cadence: monthly(12) }),
      suggestion("Guess", "weak"),
      entry({ name: "Gone", amountCents: -100, anchor: "2030-12-05", state: "dismissed" }),
      entry({ name: "Work", amountCents: 100, anchor: "2030-12-13", cadence: monthly(13) }),
      entry({ name: "Video", kind: "subscription", amountCents: -100, anchor: "2030-12-15" }),
    ]);
    expect(found.bills.map((r) => r.entry.name)).toEqual(["Guess", "Water", "Rent", "Old"]);
    expect(found.paychecks.map((r) => r.entry.name)).toEqual(["Work"]);
    expect(found.subscriptions.map((r) => r.entry.name)).toEqual(["Video"]);
    expect(found.bills.at(-1)).toMatchObject({ status: "ended", nextDue: null });
  });

  it("offers Confirm all for strong suggestions only", () => {
    const found = groups([suggestion("A", "strong"), suggestion("B", "weak")]);
    expect(found.confirmIds).toEqual(["A"]);
  });

  it("leaves a suggestion with no rhythm out of Confirm all", () => {
    const found = groups([
      { ...suggestion("A", "strong"), cadence: { every: "unknown" } },
      suggestion("B", "strong"),
    ]);
    expect(found.confirmIds).toEqual(["B"]);
  });

  it("caps Confirm all at one call's worth", () => {
    const many = Array.from({ length: 120 }, (_, i) => suggestion(`S${i}`, "strong"));
    expect(groups(many).confirmIds).toHaveLength(100);
  });

  it("gives the next date and status from the settled dues", () => {
    const water = entry({
      name: "Water",
      amountCents: -100,
      anchor: "2030-10-05",
      cadence: monthly(5),
    });
    expect(only([water])).toMatchObject({ status: "late" });
  });

  it("says since when a payee has been quiet", () => {
    const cable = entry({
      name: "Cable",
      amountCents: -6_000,
      anchor: "2030-08-05",
      cadence: monthly(5),
    });
    const paid = rows(["2030-08-05", "2030-09-05", "2030-10-05"], -6_000, "Cable");
    expect(only([cable], paid)).toMatchObject({
      problem: { type: "quiet", date: "2030-10-05" },
      nextDue: null,
    });
  });

  it("says when there was only one charge", () => {
    const once = { ...suggestion("Cover", "weak"), amountCents: -45_000 };
    expect(only([once], [row("2030-12-06", -45_000, "Cover")])).toMatchObject({
      problem: { type: "once", date: "2030-12-06" },
      nextDue: null,
    });
  });

  it("shows an offered end instead of the quiet problem", () => {
    const paper = entry({ name: "Paper", amountCents: -100, anchor: "2030-06-05" });
    const edit: ProposedEdit = { entryId: "Paper", reason: "ended", endsOn: "2030-08-01" };
    const found = only([paper], [row("2030-08-01", -100, "Paper")], [edit]);
    expect(found?.problem).toBeNull();
    expect(found?.edits).toEqual([edit]);
  });

  it("gives a range for an amount that varies, and the latest logo", () => {
    const power = entry({
      name: "Power",
      amountCents: -6_500,
      anchor: "2030-12-09",
      amountVaries: true,
    });
    const paid = [
      row("2030-10-09", -4_000, "Power"),
      row("2030-11-09", -9_000, "Power", { logoUrl: "data:image/png;base64,AA" }),
    ];
    expect(only([power], paid)).toMatchObject({
      range: { lowCents: 4_000, highCents: 9_000 },
      logoUrl: "data:image/png;base64,AA",
    });
  });

  it("cleans the bank's name on a suggestion only", () => {
    const name = "SQ *CORNER BAKERY #42";
    const raw = { name, amountCents: -100, anchor: "2030-12-20" };
    expect(only([entry(raw)])?.title).toBe(name);
    const guessed = entry({ ...raw, state: "suggested", strength: "strong" });
    expect(only([guessed])?.title).not.toBe(name);
  });
});
