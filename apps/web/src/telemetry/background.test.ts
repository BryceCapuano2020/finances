import { describe, expect, it } from "vitest";
import { inBackground, isBackground } from "./background.ts";

describe("background scope", () => {
  it("is on only while the callback starts its work", () => {
    expect(isBackground()).toBe(false);
    inBackground(() => expect(isBackground()).toBe(true));
    expect(isBackground()).toBe(false);
  });

  it("closes the scope when the callback throws", () => {
    expect(() =>
      inBackground(() => {
        throw new Error("boom");
      }),
    ).toThrow("boom");
    expect(isBackground()).toBe(false);
  });

  it("returns what the callback returns", () => {
    expect(inBackground(() => 7)).toBe(7);
  });
});
