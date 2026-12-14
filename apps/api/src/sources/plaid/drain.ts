import type { PlaidItems } from "./items.ts";
import { tryLock, unlock } from "./locks.ts";

export const drainRequested = async <T>(
  db: D1Database,
  items: PlaidItems,
  now: () => Date,
  syncOne: (itemId: string) => Promise<T>,
): Promise<T[] | null> => {
  const results: T[] = [];
  do {
    if (!(await tryLock(db, now()))) return results.length ? results : null;
    try {
      for (let next = await items.nextRequested(); next; next = await items.nextRequested())
        if (await items.claim(next.itemId, next.requestedAt))
          results.push(await syncOne(next.itemId));
    } finally {
      await unlock(db);
    }
  } while (await items.nextRequested());
  return results;
};
