import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { splitDraft } from "./split-draft.ts";

const snapshot = demoSnapshot();
const id = snapshot.transactions.find((t) => t.amountCents < -1000)?.id;

const problems = (...typed: string[]) => {
  const draft = [...typed, ""].map((text) => ({ categoryId: null, text }));
  const view = splitDraft({ snapshot, today: DEMO_TODAY }, { id, draft }) as {
    lines: { problem: string | null }[];
  };
  return view.lines.map((l) => l.problem);
};

describe("split amounts the sheet cannot read", () => {
  test.each([
    ["1.2.3", "Enter an amount"],
    ["abc", "Enter an amount"],
    ["0", "Enter an amount"],
    ["99999999999", "Too large"],
    ["", null],
    ["2.50", null],
  ])("says why for %j", (typed, said) => {
    expect(problems(typed, "1")).toEqual([said, null, null]);
  });
});
