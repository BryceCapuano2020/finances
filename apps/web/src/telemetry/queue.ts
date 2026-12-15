import { silently } from "./safe.ts";

export const createBatchQueue = <T>(cap: number, flushBatch: (batch: T[]) => void) => {
  let batch: T[] = [];
  const flush = (): void => {
    if (batch.length === 0) return;
    const sending = batch;
    batch = [];
    silently(flushBatch)(sending);
  };
  return {
    add(item: T): void {
      batch.push(item);
      if (batch.length >= cap) flush();
    },
    flush,
  };
};
