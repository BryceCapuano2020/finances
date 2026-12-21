import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "../domain.ts";
import { findTransferPairs } from "../flows/pairs.ts";
import { paybackMatch } from "./payback.ts";
import { reviewQueue } from "./queue.ts";
import { bigSnapshot } from "./scale-kit.ts";

// Plain counters, not vi.fn: a mock stores the arguments of every call, and these runs make
// hundreds of thousands of calls. Only the count is read.
const counter = vi.hoisted(() => ({ calls: 0 }));

vi.mock("../dates.ts", async (original) => {
  const real = await original<typeof import("../dates.ts")>();
  return {
    ...real,
    daysBetween: (...args: Parameters<typeof real.daysBetween>) => {
      counter.calls += 1;
      return real.daysBetween(...args);
    },
    dayNumber: (...args: Parameters<typeof real.dayNumber>) => {
      counter.calls += 1;
      return real.dayNumber(...args);
    },
  };
});

// Work, not wall time: a count of date calls does not change when the machine is busy.
const dateCalls = <T>(run: () => T): { value: T; calls: number } => {
  counter.calls = 0;
  const value = run();
  return { value, calls: counter.calls };
};

describe("derivation at 20,000 transactions", () => {
  const COUNT = 20_000;
  // Each test builds its own ledger: the pair and payback caches are keyed by snapshot, so a shared
  // one would hide work from later tests.
  let ledger: Snapshot;
  beforeEach(() => {
    ledger = bigSnapshot(COUNT);
  });
  // Measured today: pairs 15 calls per row, payback 0.7, queue 34. Scanning every
  // outflow against every inflow would cost over 30 million, so these catch a quadratic pass.
  const PAIRS_CALLS = COUNT * 30;
  const PAYBACK_CALLS = COUNT * 2;
  const QUEUE_CALLS = COUNT * 60;

  it("pairs transfers in linear work", () => {
    const { value, calls } = dateCalls(() => findTransferPairs(ledger));
    expect(value.length).toBeGreaterThan(1000);
    expect(calls).toBeLessThan(PAIRS_CALLS);
  });

  it("matches one payback in linear work", () => {
    const credit = ledger.transactions.find((t) => t.amountCents > 0 && !t.reviewed);
    if (!credit) throw new Error("no credit");
    const { calls } = dateCalls(() => paybackMatch(ledger, credit));
    expect(calls).toBeLessThan(PAYBACK_CALLS);
  });

  it("builds the review queue in linear work", () => {
    const { value, calls } = dateCalls(() => reviewQueue(ledger));
    expect(value.length).toBeGreaterThan(1000);
    expect(calls).toBeLessThan(QUEUE_CALLS);
  });
});
