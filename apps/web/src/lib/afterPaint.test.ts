import { afterEach, describe, expect, it, vi } from "vitest";
import { afterPaint } from "./afterPaint.ts";

describe("afterPaint", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("runs once the frame the caller started in has been drawn", () => {
    const frames: Array<() => void> = [];
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => frames.push(f));
    const ran = vi.fn();
    afterPaint(ran);
    expect(ran).not.toHaveBeenCalled();
    frames.shift()?.();
    expect(ran).not.toHaveBeenCalled();
    frames.shift()?.();
    expect(ran).toHaveBeenCalledTimes(1);
  });
});
