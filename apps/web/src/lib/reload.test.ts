import { describe, expect, it } from "vitest";
import { ApiError } from "../api.ts";
import { canReloadPage, reloadOnce, reloadOnceOnline, shouldReloadPage } from "./reload.ts";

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

describe("canReloadPage", () => {
  it("is off in demo mode where edits live in memory", () => {
    expect(canReloadPage("?demo")).toBe(false);
  });
  it("is on for the live app", () => {
    expect(canReloadPage("")).toBe(true);
  });
});

describe("reloadOnce", () => {
  const storage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };
  it("reloads the first time and never twice in a row", () => {
    const store = storage();
    let reloads = 0;
    expect(reloadOnce(store, () => reloads++)).toBe(true);
    expect(reloadOnce(store, () => reloads++)).toBe(false);
    expect(reloads).toBe(1);
  });
});

describe("reloadOnceOnline", () => {
  const storage = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };
  it("does not reload or use up the one reload while offline", () => {
    const store = storage();
    let reloads = 0;
    expect(reloadOnceOnline(false, store, () => reloads++)).toBe(false);
    expect(reloads).toBe(0);
    expect(reloadOnceOnline(true, store, () => reloads++)).toBe(true);
    expect(reloads).toBe(1);
  });
});
