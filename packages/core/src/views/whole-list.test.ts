import { describe, expect, test } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../demo/index.ts";
import { narrowsFrom, rowsGiveTotal, type ShownList } from "./whole-list.ts";

describe("narrowsFrom", () => {
  test("more text typed after the same text narrows", () => {
    expect(narrowsFrom({ text: "Caf" }, { text: "café " })).toBe(true);
    expect(narrowsFrom({}, { text: "c" })).toBe(true);
    expect(narrowsFrom({ text: "ΟΔΟΣ" }, { text: "οδος a" })).toBe(true);
  });
  test("text put in front can find the start of another bank word", () => {
    expect(narrowsFrom({ text: "nge" }, { text: "ange" })).toBe(false);
  });
  test("text that reads as an amount matches amounts, not words", () => {
    expect(narrowsFrom({ text: "1" }, { text: "12" })).toBe(false);
    expect(narrowsFrom({ text: "12" }, { text: "12 mile" })).toBe(false);
    expect(narrowsFrom({ text: "$" }, { text: "$12" })).toBe(false);
    expect(narrowsFrom({ text: "12" }, { text: "12" })).toBe(true);
  });
  test("any change of a filter does not narrow", () => {
    expect(narrowsFrom({ text: "a" }, { text: "ab", direction: "in" })).toBe(false);
    expect(narrowsFrom({ categoryIds: ["x"] }, {})).toBe(false);
    expect(narrowsFrom({ tagIds: [] }, {})).toBe(true);
  });
  test("shorter or other text does not narrow", () => {
    expect(narrowsFrom({ text: "ab" }, { text: "a" })).toBe(false);
    expect(narrowsFrom({ text: "ab" }, { text: "cd" })).toBe(false);
  });
});

describe("rowsGiveTotal", () => {
  const snapshot = demoSnapshot();
  const rows = snapshot.transactions.filter((t) => t.date < DEMO_TODAY).slice(0, 5);
  const shown: ShownList = {
    held: {},
    query: { text: "a" },
    rows,
    snapshot,
    today: DEMO_TODAY,
    listedFrom: "2000-01-01",
    accounts: snapshot.accounts,
  };
  const [first] = rows;
  if (!first) throw new Error("the demo has no rows");

  test("uses rows the snapshot holds as they are", () => {
    expect(rowsGiveTotal(shown)).toBe(true);
  });
  test.each([
    ["the snapshot lacks, such as one from an older year", { id: "gone" }],
    ["changed since, such as by an edit not yet counted", { amountCents: first.amountCents - 1 }],
    ["dated today, which the server may not have reached", { date: DEMO_TODAY }],
  ])("asks for a row %s", (_, over) => {
    expect(rowsGiveTotal({ ...shown, rows: [{ ...first, ...over }] })).toBe(false);
  });
  const [one, two] = snapshot.accounts;
  if (!one || !two) throw new Error("the demo has too few accounts");

  // Its rows still count, but the screen's snapshot no longer knows the account.
  test("asks when an account is hidden", () => {
    const accounts = snapshot.accounts.map((a) => (a.id === two.id ? { ...a, hidden: true } : a));
    expect(rowsGiveTotal({ ...shown, accounts })).toBe(false);
  });
  test("asks when a filter names part of a merged account", () => {
    const accounts = [one, { ...one, id: "copy" }];
    for (const query of [{ accountIds: [one.id] }, { exceptAccountIds: ["copy"] }])
      expect(rowsGiveTotal({ ...shown, held: query, query, rows: [], accounts })).toBe(false);
    const query = { accountIds: [one.id, "copy"] };
    expect(rowsGiveTotal({ ...shown, held: query, query, rows: [], accounts })).toBe(true);
  });
  test("asks for the To review list", () => {
    const query = { reviewed: false };
    expect(rowsGiveTotal({ ...shown, held: query, query })).toBe(false);
  });
  test("asks when history starts before the list reads", () => {
    const older = { before: "2000-01-01", firstDate: "1999-05-01", totals: [] };
    expect(rowsGiveTotal({ ...shown, snapshot: { ...snapshot, older } })).toBe(false);
  });
});
