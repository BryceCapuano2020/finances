import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STEP, useGradual } from "./useGradual.ts";

// The hook's one state slot and its effect, without a DOM to mount it in.
const slot = vi.hoisted(() => ({ value: undefined as number | undefined }));
vi.mock("react", () => ({
  useState: (initial: number) => {
    slot.value ??= initial;
    return [slot.value, (next: (n: number) => number) => (slot.value = next(slot.value ?? 0))];
  },
  useEffect: (effect: () => void) => effect(),
}));

const FIRST = 12;

// Renders, lets one turn pass, and renders again.
const nextRender = (total: number): number => {
  useGradual(total);
  vi.runOnlyPendingTimers();
  return useGradual(total);
};

describe("useGradual", () => {
  beforeEach(() => {
    slot.value = undefined;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("draws the first screen at once, then grows by one chunk", () => {
    expect(useGradual(500)).toBe(FIRST);
    vi.clearAllTimers();
    expect(nextRender(500)).toBe(FIRST + STEP);
  });
  it("stops at the total", () => {
    expect(nextRender(FIRST + 1)).toBe(FIRST + 1);
    expect(nextRender(5)).toBe(5);
  });
});
