import type { Snapshot } from "./merchant.ts";

interface Held {
  change: (s: Snapshot) => Snapshot;
  dropped: boolean;
}

const held = new Set<Held>();

/**
 * A change the server has not been sent yet. `sent` keeps it on reads already under way, which may
 * not hold it, and `drop` takes it off every read.
 */
export const holdOverReads = (change: (s: Snapshot) => Snapshot) => {
  const entry: Held = { change, dropped: false };
  held.add(entry);
  return {
    sent: (): void => {
      held.delete(entry);
    },
    drop: (): void => {
      entry.dropped = true;
      held.delete(entry);
    },
  };
};

/** Call as a read starts; apply the result to what it returns. */
export const captureHeld = () => {
  const early = [...held];
  return (snapshot: Snapshot): Snapshot =>
    [...new Set([...early, ...held])]
      .filter((entry) => !entry.dropped)
      .reduce((s, entry) => entry.change(s), snapshot);
};
