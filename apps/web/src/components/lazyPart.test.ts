import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const reload = vi.fn();
vi.doMock("../lib/reload.ts", () => ({ reloadForNewBuild: reload }));
vi.resetModules();
const { loadFailures, lazyPart, RETRY_AFTER_MS } = await import("./lazyPart.tsx");

afterAll(() => {
  vi.doUnmock("../lib/reload.ts");
  vi.resetModules();
});

const gone = () => Promise.reject(new TypeError("gone"));

describe("lazyPart", () => {
  afterEach(() => {
    vi.useRealTimers();
    reload.mockClear();
  });

  it("asks for no reload when a screen fails in the background", async () => {
    await expect(lazyPart(gone).preload()).rejects.toThrow("gone");
    expect(reload).not.toHaveBeenCalled();
  });

  it("asks for one reload when an opened screen fails, however often it renders", async () => {
    const part = lazyPart(gone);
    const first = part.open();
    expect(part.open()).toBe(first);
    await expect(first).rejects.toSatisfy((e) => loadFailures.has(e as object));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed load for the renders that follow it, then loads again", async () => {
    vi.useFakeTimers();
    const load = vi.fn(gone);
    const part = lazyPart(load);
    const first = part.preload();
    await expect(first).rejects.toThrow("gone");
    expect(part.preload()).toBe(first);
    vi.advanceTimersByTime(RETRY_AFTER_MS);
    await expect(part.preload()).rejects.toThrow("gone");
    expect(load).toHaveBeenCalledTimes(2);
  });
});
