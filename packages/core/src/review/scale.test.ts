import { describe, expect, it } from "vitest";
import { findTransferPairs } from "../flows/pairs.ts";
import { paybackMatch } from "./payback.ts";
import { reviewQueue } from "./queue.ts";
import { bigSnapshot } from "./scale-kit.ts";

const timed = <T>(run: () => T): { value: T; ms: number } => {
  const start = performance.now();
  const value = run();
  return { value, ms: performance.now() - start };
};

describe("derivation at 20,000 transactions", () => {
  const snapshot = bigSnapshot(20_000);
  const BOUND_MS = 1500;

  it("pairs transfers in time", () => {
    const { value, ms } = timed(() => findTransferPairs(snapshot));
    expect(value.length).toBeGreaterThan(1000);
    expect(ms).toBeLessThan(BOUND_MS);
  });

  it("matches one payback in time", () => {
    const credit = snapshot.transactions.find((t) => t.amountCents > 0 && !t.reviewed);
    if (!credit) throw new Error("no credit");
    const { ms } = timed(() => paybackMatch(snapshot, credit));
    expect(ms).toBeLessThan(100);
  });

  it("builds the review queue in time", () => {
    const { value, ms } = timed(() => reviewQueue(snapshot));
    expect(value.length).toBeGreaterThan(1000);
    expect(ms).toBeLessThan(BOUND_MS);
  });
});
