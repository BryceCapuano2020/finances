import type { ScheduleRow } from "@finances/core";
import { describe, expect, it } from "vitest";
import { draftOf, inputOf, rebased } from "./scheduleDraft.ts";

const TODAY = "2030-12-10";

const row: ScheduleRow = {
  entry: {
    id: "manual:1",
    kind: "bill",
    name: "Water",
    payees: ["Water"],
    categoryId: "utilities",
    accountId: null,
    amountCents: -4_200,
    amountVaries: false,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: 12 },
    anchor: "2030-01-12",
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  },
  title: "Water",
  logoUrl: null,
  nextDue: "2030-12-12",
  status: "due",
  range: null,
  problem: null,
  edits: [],
};

describe("schedule draft", () => {
  it("shows the next date and a positive amount", () => {
    expect(draftOf(row, TODAY)).toMatchObject({
      amount: "$42",
      next: "2030-12-12",
      choice: "Monthly",
    });
  });

  it("sends nothing for an untouched entry", () => {
    expect(inputOf(draftOf(row, TODAY), row, TODAY)).toEqual({ input: {} });
  });

  it("sends only what changed", () => {
    const draft = { ...draftOf(row, TODAY), amount: "$45.50" };
    expect(inputOf(draft, row, TODAY)).toEqual({ input: { amountCents: -4_550 } });
  });

  it("anchors a new cadence on the next date", () => {
    const draft = { ...draftOf(row, TODAY), choice: "Every 2 weeks" as const };
    expect(inputOf(draft, row, TODAY)).toEqual({
      input: { cadence: { every: "week", interval: 2 }, anchor: "2030-12-12" },
    });
  });

  it("flips the sign with the kind", () => {
    const draft = { ...draftOf(row, TODAY), kind: "paycheck" as const };
    expect(inputOf(draft, row, TODAY)).toEqual({
      input: { kind: "paycheck", amountCents: 4_200 },
    });
  });

  it("sends a whole new entry", () => {
    const draft = { ...draftOf(null, TODAY), name: " Gym ", amount: "$20" };
    expect(inputOf(draft, null, TODAY)).toEqual({
      input: {
        kind: "bill",
        name: "Gym",
        amountCents: -2_000,
        amountVaries: false,
        cadence: { every: "month", interval: 1, day: 10 },
        anchor: TODAY,
        accountId: null,
        categoryId: null,
        endsOn: null,
      },
    });
  });

  it("asks how often when the rhythm is unknown", () => {
    const unknown: ScheduleRow = {
      ...row,
      entry: { ...row.entry, cadence: { every: "unknown" } },
    };
    const draft = draftOf(unknown, TODAY);
    expect(draft.choice).toBe("");
    expect(inputOf({ ...draft, amount: "$50" }, unknown, TODAY)).toEqual({
      error: "How often is needed",
    });
    expect(inputOf({ ...draft, choice: "Yearly" }, unknown, TODAY)).toEqual({
      input: { cadence: { every: "month", interval: 12, day: 12 }, anchor: "2030-12-12" },
    });
  });

  it("keeps what was typed over a fresher entry", () => {
    const base = draftOf(row, TODAY);
    const fresh = draftOf({ ...row, entry: { ...row.entry, amountCents: -4_900 } }, TODAY);
    expect(rebased(base, { ...base, name: "Water Co" }, fresh)).toEqual({
      ...fresh,
      name: "Water Co",
    });
  });

  it("names the field that is missing", () => {
    const empty = draftOf(null, TODAY);
    expect(inputOf(empty, null, TODAY)).toEqual({ error: "Name is needed" });
    expect(inputOf({ ...empty, name: "Gym" }, null, TODAY)).toEqual({ error: "Amount is needed" });
    expect(inputOf({ ...empty, name: "Gym", amount: "$0" }, null, TODAY)).toEqual({
      error: "Amount is needed",
    });
  });

  it("says what is wrong in the form's own words", () => {
    const fresh = { ...draftOf(null, TODAY), amount: "$5" };
    expect(inputOf({ ...fresh, name: "???" }, null, TODAY)).toEqual({
      error: "Name needs a letter or number",
    });
    const early = { ...draftOf(row, TODAY), endsOn: "2029-01-01" };
    expect(inputOf(early, row, TODAY)).toEqual({ error: "Ends is before the first date" });
  });
});

describe("a typed amount", () => {
  const sent = (amount: string) => inputOf({ ...draftOf(row, TODAY), amount }, row, TODAY);

  it.each(["$10,000,000.01", "$99,999,999,999", "10000001"])("says %s is too large", (amount) => {
    expect(sent(amount)).toEqual({ error: "Amount is too large" });
  });

  it.each(["", "$0", "$0.00"])("says %j is needed", (amount) => {
    expect(sent(amount)).toEqual({ error: "Amount is needed" });
  });

  it("takes the largest amount and cents with separators", () => {
    expect(sent("$10,000,000")).toEqual({ input: { amountCents: -1_000_000_000 } });
    expect(sent("$12,345.67")).toEqual({ input: { amountCents: -1_234_567 } });
  });
});
