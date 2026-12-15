import { describe, expect, it } from "vitest";
import { silently } from "./safe.ts";

describe("silently", () => {
  it("runs the function", () => {
    let ran = false;
    silently(() => {
      ran = true;
    })();
    expect(ran).toBe(true);
  });

  it("swallows sync and async failures", async () => {
    expect(() =>
      silently(() => {
        throw new Error("sync");
      })(),
    ).not.toThrow();
    await expect(
      Promise.resolve(
        silently(async () => {
          throw new Error("async");
        })(),
      ),
    ).resolves.toBeUndefined();
  });
});
