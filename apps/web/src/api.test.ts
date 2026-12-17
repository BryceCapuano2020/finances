import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, errorMessage, getJson, postJson, REQUEST_TIMEOUT_MS } from "./api.ts";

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
  it("reads a network failure as offline", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe("Offline. Not saved.");
    expect(errorMessage(new TypeError("Load failed"))).toBe("Offline. Not saved.");
    expect(errorMessage(new ApiError(400, "bad cap"))).toBe("bad cap");
    expect(errorMessage("x")).toBe("Request failed");
  });
});
