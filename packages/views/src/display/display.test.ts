import { displayPagePreferences } from "@finances/core";
import { describe, expect, it } from "vitest";
import { displayViews } from "./index.ts";

const shown = (preferences?: object) =>
  displayViews.display?.({ snapshot: { preferences }, today: "2030-01-15" } as never) as Record<
    string,
    any
  >;

describe("display", () => {
  it("lists every Display page preference with its stored value", () => {
    expect(shown().rows.map((r: { key: string }) => r.key)).toEqual(displayPagePreferences());
    expect(shown().rows[0]).toEqual({ key: "showCents", label: "Show cents", on: false });
    expect(shown({ showCents: true }).rows[0].on).toBe(true);
  });
});
