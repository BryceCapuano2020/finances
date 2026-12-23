import { describe, expect, it } from "vitest";
import { shortMessage } from "./short-message.ts";

describe("shortMessage", () => {
  it("leaves a short message alone", () => {
    expect(shortMessage("no schedule entry s1")).toBe("no schedule entry s1");
  });

  it("cuts a long one to 200 characters", () => {
    const cut = shortMessage(`no schedule entry ${"a".repeat(5000)}`);
    expect(cut).toHaveLength(200);
    expect(cut.startsWith("no schedule entry aaa")).toBe(true);
    expect(cut.endsWith("...")).toBe(true);
  });

  it("never leaves half of an emoji", () => {
    for (const lead of ["", "x"])
      expect(() => encodeURIComponent(shortMessage(`${lead}${"😀".repeat(500)}`))).not.toThrow();
  });
});
