import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiError } from "../api.ts";
import { requestLinkToken } from "./plaidFlow.ts";

afterEach(() => vi.unstubAllGlobals());

const failWith = (status: number, body: string) =>
  vi.stubGlobal("fetch", async () => new Response(body, { status }));

describe("requestLinkToken", () => {
  it("turns a Plaid failure into one plain line and keeps Plaid's message as detail", async () => {
    failWith(502, '{"error":"EXAMPLE_CODE","message":"example plaid message"}');
    const err = (await requestLinkToken().catch((e) => e)) as ApiError;
    expect(err.message).toBe("Plaid couldn't start. Try again in a minute.");
    expect(err.detail).toBe("example plaid message");
  });
  it("falls back to the code when there is no message", async () => {
    failWith(502, '{"error":"EXAMPLE_CODE"}');
    const err = (await requestLinkToken().catch((e) => e)) as ApiError;
    expect(err.detail).toBe("EXAMPLE_CODE");
  });
  it("leaves other failures alone", async () => {
    failWith(404, '{"error":"missing"}');
    const err = (await requestLinkToken().catch((e) => e)) as ApiError;
    expect(err.message).toBe("missing");
    expect(err.detail).toBeUndefined();
  });
});
