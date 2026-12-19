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

  it("runs at once in a hidden tab, where frames never fire", () => {
    vi.stubGlobal("document", { visibilityState: "hidden" });
    const frame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frame);
    const ran = vi.fn();
    afterPaint(ran);
    expect(ran).toHaveBeenCalledTimes(1);
    expect(frame).not.toHaveBeenCalled();
  });
});
