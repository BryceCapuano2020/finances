import { describe, expect, test } from "vitest";
import { call } from "./call.ts";

const run = (method: string, input: unknown) => JSON.parse(call(method, JSON.stringify(input)));

describe("call", () => {
  test("returns the package version", () => {
    expect(run("version", {})).toEqual({ version: "0.1.0" });
  });

  test("formats cents in each style", () => {
    const format = (style: string) => run("format", { cents: -123_456, style }).text;
    expect(format("dollars")).toBe("-$1,235");
    expect(format("cents")).toBe("-$1,234.56");
    expect(format("signed")).toBe("−$1,235");
  });

  test.each([
    ["an unknown method", "nope", "{}", "Unknown method: nope"],
    ["an inherited name", "toString", "{}", "Unknown method: toString"],
    ["a non-object input", "version", "3", "Input must be a JSON object"],
    ["an unknown style", "format", '{"cents":1,"style":"x"}', "Unknown style: x"],
    ["missing cents", "format", '{"style":"dollars"}', "cents must be a number"],
    ["a missing time zone", "today", "{}", "timeZone must be a string"],
    ["a missing snapshot", "rooms", '{"today":"2030-12-10"}', "snapshot must be an object"],
    ["a bad date", "rooms", '{"snapshot":{},"today":"soon"}', "today must be YYYY-MM-DD"],
  ])("reports %s as an error", (_, method, input, error) => {
    expect(JSON.parse(call(method, input))).toEqual({ error });
  });

  test.each([
    ["invalid JSON", "version", "{"],
    ["a bad time zone", "today", '{"timeZone":"Nowhere/No"}'],
    ["a broken snapshot", "rooms", '{"snapshot":{},"today":"2030-12-10"}'],
  ])("never throws on %s", (_, method, input) => {
    expect(JSON.parse(call(method, input))).toEqual({ error: expect.any(String) });
  });
});
