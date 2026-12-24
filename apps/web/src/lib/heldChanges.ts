import type { Snapshot } from "./merchant.ts";

interface Held {
  change: (s: Snapshot) => Snapshot;
  sentAt: number;
}

const held = new Set<Held>();
let clock = 0;

/**
 * A change the server has not been sent yet. `sent` leaves it on reads started before, which may
 * not hold it, and `drop` takes it off every read.
 */
export const holdOverReads = (change: (s: Snapshot) => Snapshot) => {
  const entry: Held = { change, sentAt: Number.POSITIVE_INFINITY };
  held.add(entry);
  return {
    sent: (): void => {
      entry.sentAt = Math.min(entry.sentAt, ++clock);
    },
    drop: (): void => {
      held.delete(entry);
    },
  };
};

export const heldSoFar = (): Held[] => [...held];

/** Call as a read starts; apply the result to what it returns. */
export const captureHeld = () => {
  const startedAt = ++clock;
  return (snapshot: Snapshot, among = heldSoFar()): Snapshot =>
    among
      .filter((entry) => held.has(entry) && entry.sentAt > startedAt)
      .reduce((s, entry) => entry.change(s), snapshot);
};
