import type { Snapshot } from "./merchant.ts";

const held = new Set<(s: Snapshot) => Snapshot>();

/** Keeps a change the server has not been sent on top of every read, until released. */
export const holdOverReads = (change: (s: Snapshot) => Snapshot) => {
  held.add(change);
  return (): void => {
    held.delete(change);
  };
};

export const withHeld = (snapshot: Snapshot): Snapshot =>
  [...held].reduce((s, change) => change(s), snapshot);
