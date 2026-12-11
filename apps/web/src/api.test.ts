import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, postJson } from "./api.ts";

afterEach(() => vi.unstubAllGlobals());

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
