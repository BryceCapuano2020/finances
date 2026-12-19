import { describe, expect, it, vi } from "vitest";
import * as dates from "../dates.ts";
import { findTransferPairs } from "../flows/pairs.ts";
import { paybackMatch } from "./payback.ts";
import { reviewQueue } from "./queue.ts";
import { bigSnapshot } from "./scale-kit.ts";

vi.mock("../dates.ts", async (original) => {
  const real = await original<typeof import("../dates.ts")>();
  return {
    ...real,
    daysBetween: vi.fn(real.daysBetween),
    dayNumber: vi.fn(real.dayNumber),
  };
});

// Work, not wall time: a count of date calls does not change when the machine is busy.
const dateCalls = <T>(run: () => T): { value: T; calls: number } => {
  vi.mocked(dates.daysBetween).mockClear();
  vi.mocked(dates.dayNumber).mockClear();
  const value = run();
  const calls =
    vi.mocked(dates.daysBetween).mock.calls.length + vi.mocked(dates.dayNumber).mock.calls.length;
  return { value, calls };
};

describe("derivation at 20,000 transactions", () => {
  const COUNT = 20_000;
  // Measured today: pairs 15 calls per row, payback 0.7, queue 34. Scanning every
  // outflow against every inflow would cost over 30 million, so these catch a quadratic pass.
  const PAIRS_CALLS = COUNT * 30;
  const PAYBACK_CALLS = COUNT * 2;
  const QUEUE_CALLS = COUNT * 60;

  it("pairs transfers in linear work", () => {
    const { value, calls } = dateCalls(() => findTransferPairs(bigSnapshot(COUNT)));
    expect(value.length).toBeGreaterThan(1000);
    expect(calls).toBeLessThan(PAIRS_CALLS);
  });

  it("matches one payback in linear work", () => {
    const snapshot = bigSnapshot(COUNT);
    const credit = snapshot.transactions.find((t) => t.amountCents > 0 && !t.reviewed);
    if (!credit) throw new Error("no credit");
    const { calls } = dateCalls(() => paybackMatch(snapshot, credit));
    expect(calls).toBeLessThan(PAYBACK_CALLS);
  });

  it("builds the review queue in linear work", () => {
    const { value, calls } = dateCalls(() => reviewQueue(bigSnapshot(COUNT)));
    expect(value.length).toBeGreaterThan(1000);
    expect(calls).toBeLessThan(QUEUE_CALLS);
  });
});
