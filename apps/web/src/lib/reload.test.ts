import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api.ts";
import { canReloadPage, shouldReloadPage } from "./reload.ts";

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

// A browser page, with the module loaded into it as the app loads it.
const openPage = async (online = true) => {
  const data = new Map<string, string>();
  const reload = vi.fn();
  const window = Object.assign(new EventTarget(), { location: { reload } });
  const navigator = { onLine: online };
  vi.resetModules();
  vi.stubGlobal("window", window);
  vi.stubGlobal("navigator", navigator);
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  });
  const { reloadForNewBuild } = await import("./reload.ts");
  return { reload, window, navigator, reloadForNewBuild };
};

describe("reloadForNewBuild", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reloads the first time and never twice in a row", async () => {
    const page = await openPage();
    page.reloadForNewBuild();
    page.reloadForNewBuild();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload or use up the one reload while offline", async () => {
    const page = await openPage(false);
    page.reloadForNewBuild();
    expect(page.reload).not.toHaveBeenCalled();
    page.navigator.onLine = true;
    page.window.dispatchEvent(new Event("online"));
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it("does not reload from the moment a navigation away starts", async () => {
    const page = await openPage();
    page.window.dispatchEvent(new Event("beforeunload"));
    page.reloadForNewBuild();
    expect(page.reload).not.toHaveBeenCalled();
  });

  it.each(["pageshow", "pointerdown", "keydown"])("reloads again after %s", async (event) => {
    const page = await openPage();
    page.window.dispatchEvent(new Event("beforeunload"));
    page.window.dispatchEvent(new Event(event));
    page.reloadForNewBuild();
    expect(page.reload).toHaveBeenCalledTimes(1);
  });
});
