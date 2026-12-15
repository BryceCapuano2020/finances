import { describe, expect, it } from "vitest";
import { codeFromMessage, codeFromStatus, errorClassOf } from "./errors.ts";

describe("codeFromMessage", () => {
  it.each([
    ["The request timed out", "timeout"],
    ["Access expired", "access_expired"],
    ["That item changed since. Nothing was undone.", "changed_since"],
    ["GET /api/snapshot 503", "http_5xx"],
    ["POST /api/rules 422", "http_4xx"],
    ["Something only the server knew", "unknown"],
  ])("maps %s", (message, code) => expect(codeFromMessage(message)).toBe(code));
});

describe("codeFromStatus", () => {
  it.each([
    [408, "timeout"],
    [401, "access_expired"],
    [403, "access_expired"],
    [404, "http_4xx"],
    [500, "http_5xx"],
  ])("maps %i", (status, code) => expect(codeFromStatus(status)).toBe(code));
});

describe("errorClassOf", () => {
  it("returns only the class name", () => {
    expect(errorClassOf(new TypeError("secret text"))).toBe("TypeError");
    expect(errorClassOf("a string")).toBe("NonError");
  });

  it("rejects names that could carry data", () => {
    const odd = new Error("x");
    odd.name = "bad name with spaces 4200";
    expect(errorClassOf(odd)).toBe("Error");
  });
});
