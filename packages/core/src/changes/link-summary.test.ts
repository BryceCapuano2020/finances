import { describe, expect, it } from "vitest";
import { movedCents, movedTone, rowAmountCents, rowTone } from "./moved.ts";
import { changeSummary } from "./summary.ts";
import type { ChangeBatch, ChangeRow } from "./types.ts";
import { isUndoable } from "./undoable.ts";

const batch = (rows: ChangeRow[]): ChangeBatch => ({
  id: "b1",
  at: "2030-12-04T00:00:00Z",
  actor: { kind: "user" },
  rows,
});

const on = { confirmed: 1, dismissed: 0 };
const bistro = (id: string, payback: string, cents: number, over: Partial<ChangeRow> = {}) =>
  ({
    entity: "payback_link",
    entityId: `manual:${id}`,
    field: "*",
    before: null,
    after: on,
    label: `Corner Bistro ← ${payback}`,
    date: "2030-12-04",
    amountCents: cents,
    ...over,
  }) as ChangeRow;

describe("link summaries", () => {
  it("payback create", () => {
    const rows = [bistro("p1", "Sam Poe", 4000)];
    expect(changeSummary(batch(rows))).toEqual({
      what: "Payback Corner Bistro ← Sam Poe",
      field: null,
      from: null,
      to: "Linked",
    });
    expect(movedCents(batch(rows))).toBe(4000);
  });

  it("payback replace shows the new link once", () => {
    const rows = [
      bistro("p0", "Alex Lee", 2500, { before: on, after: null, date: "2030-12-03" }),
      bistro("p1", "Sam Poe", 4000),
    ];
    expect(changeSummary(batch(rows))).toEqual({
      what: "Payback Corner Bistro ← Sam Poe",
      field: null,
      from: null,
      to: "Linked",
    });
    expect(movedCents(batch(rows))).toBe(4000);
  });

  it("transfer link", () => {
    const rows: ChangeRow[] = [
      {
        entity: "transfer_link",
        entityId: "manual:t1",
        field: "*",
        before: null,
        after: on,
        label: "Everyday Checking → Rainy Day Savings",
        date: "2030-12-05",
        amountCents: -50000,
      },
    ];
    expect(changeSummary(batch(rows))).toEqual({
      what: "Transfer Everyday Checking → Rainy Day Savings",
      field: null,
      from: null,
      to: "Linked",
    });
  });

  it("legacy row with no label", () => {
    const rows: ChangeRow[] = [
      { entity: "payback_link", entityId: "manual:p9", field: "*", before: null, after: on },
    ];
    expect(changeSummary(batch(rows))).toEqual({
      what: "Payback",
      field: null,
      from: null,
      to: "Linked",
    });
  });

  it("unlink by dismissal reads Unlinked, an unconfirmed one reads Suggestion dismissed", () => {
    const update = (confirmedBefore: number): ChangeRow[] => [
      { ...bistro("p1", "Sam Poe", 4000), field: "confirmed", before: confirmedBefore, after: 0 },
      { ...bistro("p1", "Sam Poe", 4000), field: "dismissed", before: 0, after: 1 },
    ];
    expect(changeSummary(batch(update(1))).to).toBe("Unlinked");
    expect(changeSummary(batch(update(0))).to).toBe("Suggestion dismissed");
  });

  it("deleting a confirmed link reads Unlinked, confirming a suggestion reads Linked", () => {
    expect(
      changeSummary(batch([bistro("p1", "Sam Poe", 4000, { before: on, after: null })])).to,
    ).toBe("Unlinked");
    const confirm = [{ ...bistro("p1", "Sam Poe", 4000), field: "confirmed", before: 0, after: 1 }];
    expect(changeSummary(batch(confirm)).to).toBe("Linked");
  });

  it("a link batch is never Edited", () => {
    const rows = [
      { ...bistro("p1", "Sam Poe", 4000), field: "confirmed", before: 1, after: 0 },
      { ...bistro("p1", "Sam Poe", 4000), field: "dismissed", before: 0, after: 1 },
    ];
    expect(changeSummary(batch(rows)).to).not.toBe("Edited");
  });

  it("link rows can be undone", () => {
    expect(isUndoable(batch([bistro("p1", "Sam Poe", 4000)]))).toBe(true);
  });

  it.each([50000, -50000])("a transfer of %i is 50000 and neutral", (cents) => {
    const row: ChangeRow = {
      entity: "transfer_link",
      entityId: "manual:t1",
      field: "*",
      before: null,
      after: on,
      label: "Everyday Checking → Rainy Day Savings",
      amountCents: cents,
    };
    expect(movedCents(batch([row]))).toBe(50000);
    expect(rowAmountCents(row)).toBe(50000);
    expect(movedTone(batch([row]))).toBe("neutral");
    expect(rowTone(row)).toBe("neutral");
  });

  it("leaves a payback amount signed", () => {
    expect(rowAmountCents(bistro("p1", "Sam Poe", 4000))).toBe(4000);
    expect(movedTone(batch([bistro("p1", "Sam Poe", 4000)]))).toBe("in");
    expect(movedTone(batch([bistro("p1", "Sam Poe", -4000)]))).toBe("out");
  });
});
