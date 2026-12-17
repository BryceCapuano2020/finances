// Runs async work one at a time, in call order. A job starts only after the
// previous one has settled, whether it succeeded or failed. Use it for writes
// to the same resource so the server sees them in the order the user made them.
export const createSerialQueue = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const result = tail.then(work, work);
    tail = result.catch(() => undefined);
    return result;
  };
};

// One serial queue per key, for example one per transaction id.
export const createKeyedQueue = () => {
  const queues = new Map<string, ReturnType<typeof createSerialQueue>>();
  return <T>(key: string, work: () => Promise<T>): Promise<T> => {
    let run = queues.get(key);
    if (!run) {
      run = createSerialQueue();
      queues.set(key, run);
    }
    return run(work);
  };
};
