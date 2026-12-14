import { describe, expect, it } from "vitest";
import {
  accountTag,
  confirmBody,
  initialPicks,
  missingPicks,
  optionsFor,
  type ReviewAccount,
} from "./plaidReview.ts";

const account = (match: ReviewAccount["match"], id = "p1"): ReviewAccount => ({
  plaidAccount: id,
  name: "Checking",
  type: "checking",
  mask: "4417",
  match,
  monarchAccount: null,
  adopted: { sure: 0, likely: [] },
  unmatched: { plaid: 0, monarch: 0, plaidRows: [], monarchRows: [] },
  newHistory: 0,
  tieOut: null,
});

const names = (id: string) => `Name ${id}`;

describe("initialPicks", () => {
  it("preselects a sure match, a new account, and leaves an ambiguous one open", () => {
    const picks = initialPicks([
      account({ kind: "sure", plaid: "a", monarch: "m1" }, "a"),
      account(
        {
          kind: "ambiguous",
          plaid: "b",
          candidates: [
            { id: "m2", name: "Name m2" },
            { id: "m3", name: "Name m3" },
          ],
        },
        "b",
      ),
      account({ kind: "new", plaid: "c" }, "c"),
    ]);
    expect(picks).toEqual({ a: "m1", b: undefined, c: null });
  });
});

describe("optionsFor", () => {
  it("offers the match and a new account for a sure match", () => {
    expect(optionsFor(account({ kind: "sure", plaid: "a", monarch: "m1" }), names)).toEqual([
      { label: "Name m1", value: "m1" },
      { label: "New account", value: null },
    ]);
  });
  it("offers every candidate and a new account when ambiguous", () => {
    const labels = optionsFor(
      account({
        kind: "ambiguous",
        plaid: "a",
        candidates: [
          { id: "m2", name: "Name m2" },
          { id: "m3", name: "Name m3" },
        ],
      }),
      names,
    ).map((o) => o.label);
    expect(labels).toEqual(["Name m2", "Name m3", "New account"]);
  });
  it("offers only a new account for a new match", () => {
    expect(optionsFor(account({ kind: "new", plaid: "a" }), names)).toEqual([
      { label: "New account", value: null },
    ]);
  });
});

describe("missingPicks", () => {
  it("counts accounts with no pick", () => {
    expect(missingPicks({ a: "m1", b: undefined, c: null })).toBe(1);
    expect(missingPicks({ a: "m1", c: null })).toBe(0);
  });
});

describe("confirmBody", () => {
  it("sends every pick and the accepted likely rows", () => {
    expect(confirmBody({ a: "m1", c: null }, new Set(["x"]))).toEqual({
      matches: { a: "m1", c: null },
      likelyAccepted: ["x"],
    });
  });
});

describe("accountTag", () => {
  const sure = account({ kind: "sure", plaid: "a", monarch: "m1" });
  const ambiguous = account({
    kind: "ambiguous",
    plaid: "a",
    candidates: [{ id: "m2", name: "Name m2" }],
  });
  it("tags each state", () => {
    expect(accountTag(sure, "m1")).toBe("sure");
    expect(accountTag(sure, null)).toBe("new");
    expect(accountTag(ambiguous, "m2")).toBe("picked");
    expect(accountTag(ambiguous, undefined)).toBe("pick");
  });
});
