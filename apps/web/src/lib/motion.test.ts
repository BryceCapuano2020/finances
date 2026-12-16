import { describe, expect, it } from "vitest";
import { durationMs } from "./motion.ts";

describe("durationMs", () => {
  it.each([
    [".12s", 120],
    ["120ms", 120],
    ["0.12s", 120],
    [" 0.12s ", 120],
    ["0s", 0],
    ["", 0],
    ["fast", 0],
  ])("reads %j as %d ms", (value, ms) => {
    expect(durationMs(value)).toBe(ms);
  });
});
