import { describe, expect, it } from "vitest";
import {
  accountTag,
  confirmBody,
  FIGURE_LABELS,
  footerText,
  initialPicks,
  missingPicks,
  newestFirst,
  optionsFor,
  type ReviewAccount,
  rowAmount,
  rowDate,
  TAG_LABELS,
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
  figures: [],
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

describe("review rows", () => {
  const row = (id: string, date: string) => ({ id, date, merchant: id, amountCents: 100 });

  it("sorts newest first without changing the input", () => {
    const rows = [row("a", "2030-01-02"), row("c", "2030-03-01"), row("b", "2029-12-31")];
    expect(newestFirst(rows, (r) => r.date).map((r) => r.id)).toEqual(["c", "a", "b"]);
    expect(rows[0]?.id).toBe("a");
  });

  it("shows the year only when it is not the current year", () => {
    expect(rowDate("2030-12-09", "2030-12-14")).toBe("Dec 9");
    expect(rowDate("2029-12-30", "2030-12-14")).toBe("Dec 30, 2029");
  });

  it("marks money in with a plus and leaves spending unsigned", () => {
    expect(rowAmount(190_000)).toBe("+$1,900");
    expect(rowAmount(-4_600)).toBe("$46");
  });
});

describe("review words", () => {
  it("uses the table E labels", () => {
    expect(TAG_LABELS).toEqual({
      sure: "Matched",
      picked: "Matched",
      new: "New",
      pick: "Pick one",
    });
    expect(FIGURE_LABELS).toEqual({
      sure: "Matched",
      likely: "Likely",
      onlyIngot: "Only in Ingot",
      onlyBank: "Only at bank",
      added: "Added",
    });
  });
  it("says how many accounts still need a pick", () => {
    expect(footerText(0)).toBe("Ready");
    expect(footerText(1)).toBe("1 to pick");
    expect(footerText(3)).toBe("3 to pick");
  });
});
