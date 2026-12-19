import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  errorMessage,
  getJson,
  NetworkError,
  postJson,
  REQUEST_TIMEOUT_MS,
} from "./api.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("api errors", () => {
  it("carries the status", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response('{"error":"insight not found"}', { status: 404 }),
    );
    const err = (await postJson("/api/insights/x/dismiss").catch((e) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.message).toBe("insight not found");
  });
});

describe("api expiry and timeout", () => {
  it("treats 403 as expired access", async () => {
    vi.stubGlobal("fetch", async () => new Response("forbidden", { status: 403 }));
    const err = (await getJson("/api/x").catch((e) => e)) as ApiError;
    expect(err.status).toBe(401);
  });
  it("treats a 200 HTML login page as expired access", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response("<html></html>", { status: 200, headers: { "content-type": "text/html" } }),
    );
    const err = (await getJson("/api/x").catch((e) => e)) as ApiError;
    expect(err.status).toBe(401);
  });
  it("gives up on a hanging request", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      (_: string, init: RequestInit) =>
        new Promise((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("a", "AbortError")));
        }),
    );
    const pending = getJson("/api/x").catch((e) => e);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const err = (await pending) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(408);
  });
});

describe("errorMessage", () => {
  it("reads a failed fetch as offline", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    const err = (await postJson("/api/x").catch((e) => e)) as Error;
    expect(err).toBeInstanceOf(NetworkError);
    expect(err).toBeInstanceOf(TypeError);
    expect(err.message).toBe("Offline");
    expect(errorMessage(err)).toBe("Offline");
    expect(errorMessage(new TypeError("x is undefined"))).toBe("x is undefined");
  });
});

describe("api caller abort", () => {
  const hanging = (_: string, init: RequestInit) =>
    new Promise((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("a", "AbortError")));
    });
  it("stops the fetch when the caller aborts and stays quiet", async () => {
    vi.stubGlobal("fetch", hanging);
    const caller = new AbortController();
    const pending = getJson("/api/x", caller.signal).catch((e) => e);
    caller.abort();
    const err = await pending;
    expect(err).toBeInstanceOf(DOMException);
    expect((err as DOMException).name).toBe("AbortError");
  });
  it("does not start a fetch for a signal that is already aborted", async () => {
    const fetchSpy = vi.fn(hanging);
    vi.stubGlobal("fetch", fetchSpy);
    const caller = new AbortController();
    caller.abort();
    const err = await getJson("/api/x", caller.signal).catch((e) => e);
    expect((err as DOMException).name).toBe("AbortError");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
