import { describe, expect, it } from "vitest";
import { ApiError } from "../api.ts";
import { shouldReloadPage } from "./reload.ts";

describe("shouldReloadPage", () => {
  it("reloads once on 401 or a network error", () => {
    expect(shouldReloadPage(new ApiError(401, "x"), false)).toBe(true);
    expect(shouldReloadPage(new TypeError("Failed to fetch"), false)).toBe(true);
  });
  it("does not loop", () => {
    expect(shouldReloadPage(new ApiError(401, "x"), true)).toBe(false);
  });
  it("ignores other errors", () => {
    expect(shouldReloadPage(new ApiError(500, "x"), false)).toBe(false);
    expect(shouldReloadPage(new Error("x"), false)).toBe(false);
  });
});
