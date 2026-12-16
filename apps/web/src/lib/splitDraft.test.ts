import { describe, expect, it } from "vitest";
import { draftFrom, settleDraft } from "./splitDraft.ts";

describe("split drafts", () => {
  it("start as two even lines, the first keeping the category", () => {
    expect(draftFrom(-10_001, "food", [])).toEqual([
      { categoryId: "food", text: "50" },
      { categoryId: null, text: "" },
    ]);
  });

  it("start from saved lines", () => {
    const saved = [
      { categoryId: "food", amountCents: -7_000 },
      { categoryId: "home", amountCents: -3_000 },
    ];
    expect(draftFrom(-10_000, "food", saved)).toEqual([
      { categoryId: "food", text: "70" },
      { categoryId: "home", text: "" },
    ]);
  });

  it("settle with the sign of the row and the remainder on the last line", () => {
    const draft = [
      { categoryId: "food", text: "60.01" },
      { categoryId: "home", text: "" },
    ];
    expect(settleDraft(-10_000, draft)).toEqual({
      lastCents: 3_999,
      overCents: 0,
      lines: [
        { categoryId: "food", amountCents: -6_001 },
        { categoryId: "home", amountCents: -3_999 },
      ],
    });
  });

  it("refuse a line that is not money or more than the amount", () => {
    expect(
      settleDraft(-100, [
        { categoryId: null, text: "x" },
        { categoryId: null, text: "" },
      ]).lines,
    ).toBeNull();
    expect(
      settleDraft(-100, [
        { categoryId: null, text: "2" },
        { categoryId: null, text: "" },
      ]),
    ).toEqual({
      lastCents: -100,
      overCents: 100,
      lines: null,
    });
  });

  it("reports an overshoot as an amount over", () => {
    const draft = [
      { categoryId: null, text: "90" },
      { categoryId: null, text: "" },
    ];
    expect(settleDraft(-8_000, draft)).toMatchObject({ overCents: 1_000, lines: null });
  });
});
