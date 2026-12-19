// Tracks work that will still produce a point, so a test can wait for it instead of a timer.
export const createIdle = () => {
  const pending = new Set<Promise<void>>();
  return {
    track(work: Promise<unknown>): void {
      const done = work.then(
        () => undefined,
        () => undefined,
      );
      pending.add(done);
      done.then(() => pending.delete(done));
    },
    async whenIdle(): Promise<void> {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
};
