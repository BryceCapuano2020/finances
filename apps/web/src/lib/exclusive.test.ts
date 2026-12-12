import { describe, expect, it } from "vitest";
import { createGate } from "./exclusive.ts";

describe("createGate", () => {
  it("runs one task at a time and drops overlapping calls", async () => {
    const gate = createGate();
    let runs = 0;
    const slow = () => {
      runs += 1;
      return new Promise<string>((done) => setTimeout(() => done("ok"), 5));
    };
    const [a, b] = await Promise.all([gate(slow), gate(slow)]);
    expect(runs).toBe(1);
    expect(a).toBe("ok");
    expect(b).toBeUndefined();
  });
  it("opens again after the task settles, even on failure", async () => {
    const gate = createGate();
    await gate(() => Promise.reject(new Error("x"))).catch(() => {});
    expect(await gate(async () => 1)).toBe(1);
  });
});
