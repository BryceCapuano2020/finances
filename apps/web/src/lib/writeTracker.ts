/**
 * Counts saves in flight. A failed save leaves a rollback behind; the screen
 * is only re-read once the last save settles, so the read sees every save that worked.
 * `started` tells a read whether a save began after it, which makes its answer too old.
 */
export const createWriteTracker = () => {
  let inFlight = 0;
  let started = 0;
  let rollbacks: Array<() => void> = [];
  const waiting: Array<() => void> = [];
  return {
    start: (): void => {
      inFlight += 1;
      started += 1;
    },
    /** Returns the rollbacks to settle when a resync is due, or null while saves are still in flight. */
    finish: (rollback?: () => void): Array<() => void> | null => {
      inFlight -= 1;
      if (rollback) rollbacks.push(rollback);
      if (inFlight === 0) for (const resolve of waiting.splice(0)) resolve();
      if (inFlight > 0 || rollbacks.length === 0) return null;
      const due = rollbacks;
      rollbacks = [];
      return due;
    },
    busy: (): boolean => inFlight > 0,
    settled: (): Promise<void> =>
      new Promise((resolve) => {
        if (inFlight === 0) resolve();
        else waiting.push(resolve);
      }),
    started: (): number => started,
    /** The last save in flight settles with a re-read, even if every save works. */
    oweRead: (): void => {
      rollbacks.push(() => {});
    },
  };
};

/**
 * Reads once no save is in flight, and again if one began meanwhile, so a read never takes a save
 * off the screen. A null read was replaced by a newer one.
 */
export const readBetweenSaves = async <T>(
  tracker: Pick<ReturnType<typeof createWriteTracker>, "settled" | "started" | "busy">,
  read: () => Promise<T | null>,
  apply: (fresh: T) => void,
): Promise<void> => {
  for (;;) {
    await tracker.settled();
    const seen = tracker.started();
    const fresh = await read();
    if (tracker.busy() || tracker.started() !== seen) continue;
    if (fresh !== null) apply(fresh);
    return;
  }
};
