import { describe, expect, it } from "vitest";
import { linkFigures } from "./link-figures.ts";
import type { RowMatches } from "./types.ts";

const pair = (i: number) => ({ plaid_id: `p${i}`, monarch_id: `m${i}` });
const matches = (over: Partial<RowMatches>): RowMatches => ({
  sure: [],
  likely: [],
  unmatched_plaid: [],
  unmatched_monarch: [],
  older_monarch: [],
  history: [],
  ...over,
});

describe("linkFigures", () => {
  it("lists only nonzero counts in a fixed order", () => {
    const figures = linkFigures(
      matches({
        history: ["h1"],
        unmatched_plaid: ["b1", "b2"],
        likely: [pair(1)],
        sure: [pair(2), pair(3), pair(4)],
        unmatched_monarch: ["i1"],
      }),
      9,
    );
    expect(figures).toEqual([
      { key: "sure", count: 3 },
      { key: "likely", count: 1 },
      { key: "onlyIngot", count: 1 },
      { key: "onlyBank", count: 2 },
      { key: "added", count: 1 },
    ]);
  });

  it("omits zero counts", () => {
    expect(linkFigures(matches({ sure: [pair(1)] }), 1)).toEqual([{ key: "sure", count: 1 }]);
  });

  it("shows nothing for an account with no rows", () => {
    expect(linkFigures(matches({}), 0)).toEqual([]);
  });

  it("counts every bank row as added when no ledger account is matched", () => {
    expect(linkFigures(null, 12)).toEqual([{ key: "added", count: 12 }]);
    expect(linkFigures(null, 0)).toEqual([]);
  });

  it("does not count older ledger rows", () => {
    expect(linkFigures(matches({ older_monarch: ["o1", "o2"] }), 0)).toEqual([]);
  });
});
