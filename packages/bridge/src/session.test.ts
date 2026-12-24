import { beforeEach, describe, expect, test } from "vitest";
import { household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const open = (snapshot: object, since?: number) =>
  json(session.open(JSON.stringify(snapshot), TODAY, since));
const review = (id: string, reviewed = true) =>
  json(session.edit("review", JSON.stringify({ id, reviewed })));
const rows = () => json(session.view("review", "{}")).visit.map((v: { id: string }) => v.id);
const held = () => json(session.text());
const reviewedOf = (snapshot: { transactions: { id: string; reviewed: boolean }[] }) =>
  Object.fromEntries(snapshot.transactions.map((t) => [t.id, t.reviewed]));

beforeEach(() => {
  session.close();
  open(household());
});

describe("open", () => {
  test("keeps every field of the response", () => {
    const full = household({
      transactions: [
        row("t1", {
          sourceMerchant: "MKT 01",
          splits: [{ categoryId: "c1", amountCents: -1234 }],
        }),
      ],
      evidence: [row("t0", { date: "2029-12-30" })],
      older: { before: "2029-01-01", totals: [] },
      preferences: { showCents: true },
    } as never);
    open(full);
    expect(held()).toEqual(full);
  });

  test.each([
    ["half a response", '{"transactions":['],
    ["an error body", '{"error":"nope"}'],
    ["a list", "[]"],
  ])("refuses %s and keeps what it held", (_, text) => {
    expect(json(session.open(text, TODAY))).toEqual({ error: expect.any(String) });
    expect(rows()).toEqual(["t2", "t1"]);
  });

  test("answers nothing once closed", () => {
    session.close();
    expect(json(session.view("review", "{}"))).toEqual({ error: "Not open" });
    expect(json(session.text())).toEqual({ error: "Not open" });
  });

  test("names an unknown view", () => {
    expect(json(session.view("toString", "{}"))).toEqual({ error: "Unknown view: toString" });
  });
});

describe("edit", () => {
  test("shows at once and returns the request", () => {
    expect(review("t1")).toEqual({
      token: expect.any(Number),
      label: "Marked reviewed",
      requests: [{ method: "PATCH", path: "api/transactions/t1", body: '{"reviewed":true}' }],
      id: null,
      row: "t1",
      reread: false,
    });
    expect(rows()).toEqual(["t2"]);
  });

  test("keeps an unsaved edit out of the text to cache until it is confirmed", () => {
    const { token } = review("t1");
    expect(reviewedOf(held()).t1).toBe(false);
    session.confirm(token);
    expect(reviewedOf(held()).t1).toBe(true);
    expect(rows()).toEqual(["t2"]);
  });

  test("a failed save keeps the other of two quick edits", () => {
    const first = review("t1");
    const second = review("t2");
    session.revert(first.token);
    session.confirm(second.token);
    expect(rows()).toEqual(["t1"]);
  });

  test("two quick edits of one row keep the later one when the first save fails", () => {
    const first = review("t1", true);
    review("t1", false);
    session.revert(first.token);
    expect(rows()).toEqual(["t2", "t1"]);
  });

  test("two quick edits of one row go back to the saved one when the second fails", () => {
    const first = review("t1", true);
    const second = review("t1", false);
    session.confirm(first.token);
    session.revert(second.token);
    expect(rows()).toEqual(["t2"]);
  });

  test("stays shown when a refresh lands while it is saving", () => {
    const { token } = review("t1");
    open(household());
    expect(rows()).toEqual(["t2"]);
    session.revert(token);
    expect(rows()).toEqual(["t2", "t1"]);
  });

  test("a failed save after a refresh goes back to the refreshed row", () => {
    const { token } = review("t1", true);
    open(household({ transactions: [row("t1", { reviewed: true })] }));
    session.revert(token);
    expect(rows()).toEqual([]);
  });

  test("a save that finishes during a fetch survives the older response", () => {
    const { token } = review("t1");
    const { mark } = json(session.mark());
    session.confirm(token);
    expect(open(household(), mark - 1)).toEqual({ changed: true });
    expect(rows()).toEqual(["t2"]);
  });

  test("a save that finished before the fetch leaves the response alone", () => {
    session.confirm(review("t1").token);
    const { mark } = json(session.mark());
    expect(open(household(), mark)).toEqual({ changed: false });
    expect(rows()).toEqual(["t2", "t1"]);
  });

  test("undo after a refresh sends the reverse", () => {
    const { token } = review("t1");
    session.confirm(token);
    open(household({ transactions: [row("t1", { reviewed: true }), row("t9")] }));
    const undo = json(session.edit("undo", JSON.stringify({ token })));
    expect(undo.label).toBeNull();
    expect(undo.requests[0].body).toBe('{"reviewed":false}');
    expect(rows()).toEqual(["t9", "t1"]);
  });

  test("reaches a row held only as evidence", () => {
    open(household({ evidence: [row("t0", { date: "2029-12-30" })] }));
    session.confirm(review("t0").token);
    expect(held().evidence[0].reviewed).toBe(true);
    expect(held().transactions).toHaveLength(2);
  });

  test("asks to read again when only the server can judge the rows", () => {
    open(household({ serverJudged: { groups: [], unposted: [] } }));
    expect(review("t1").reread).toBe(true);
  });

  test("ignores a token from before a close", () => {
    const old = review("t1");
    session.close();
    open(household());
    const next = review("t2");
    expect(next.token).not.toBe(old.token);
    session.revert(old.token);
    session.confirm(old.token);
    expect(rows()).toEqual(["t1"]);
  });

  test.each([
    ["an unknown row", "review", { id: "nope", reviewed: true }],
    ["a missing flag", "review", { id: "t1" }],
    ["an unknown token", "undo", { token: -1 }],
    ["an unknown edit", "erase", { id: "t1" }],
  ])("refuses %s", (_, name, input) => {
    expect(json(session.edit(name, JSON.stringify(input)))).toEqual({ error: expect.any(String) });
    expect(rows()).toEqual(["t2", "t1"]);
  });
});
