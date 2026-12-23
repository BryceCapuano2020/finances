/**
 * Counts saves in flight. A failed save leaves a rollback behind; the screen
 * is only re-read once the last save settles, so the read sees every save that worked.
 * `started` tells a read whether a save began after it, which makes its answer too old.
 */
export const createWriteTracker = () => {
  let inFlight = 0;
  let started = 0;
  let rollbacks: Array<() => void> = [];
  return {
    start: (): void => {
      inFlight += 1;
      started += 1;
    },
    /** Returns the rollbacks to settle when a resync is due, or null while saves are still in flight. */
    finish: (rollback?: () => void): Array<() => void> | null => {
      inFlight -= 1;
      if (rollback) rollbacks.push(rollback);
      if (inFlight > 0 || rollbacks.length === 0) return null;
      const due = rollbacks;
      rollbacks = [];
      return due;
    },
    busy: (): boolean => inFlight > 0,
    started: (): number => started,
    /** The last save in flight settles with a re-read, even if every save works. */
    oweRead: (): void => {
      rollbacks.push(() => {});
    },
  };
};
