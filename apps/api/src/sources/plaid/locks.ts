const LOCK_MINUTES = 10;
const REPLAY_MINUTES = 5;
export const RUN_MINUTES = 20;

const minutesFrom = (now: Date, minutes: number) =>
  new Date(now.getTime() + minutes * 60_000).toISOString();

export const tryLock = async (
  db: D1Database,
  now: Date,
  name = "sync",
  minutes = LOCK_MINUTES,
): Promise<boolean> => {
  const result = await db
    .prepare(
      `INSERT INTO plaid_locks (name, expires_at) VALUES (?, ?)
       ON CONFLICT(name) DO UPDATE SET expires_at = excluded.expires_at
       WHERE plaid_locks.expires_at <= ?`,
    )
    .bind(name, minutesFrom(now, minutes), now.toISOString())
    .run();
  return result.meta.changes === 1;
};

export const isLocked = async (db: D1Database, now: Date, name = "sync"): Promise<boolean> =>
  (await db
    .prepare("SELECT 1 FROM plaid_locks WHERE name = ? AND expires_at > ?")
    .bind(name, now.toISOString())
    .first()) !== null;

export const unlock = async (db: D1Database, name = "sync") => {
  await db.prepare("DELETE FROM plaid_locks WHERE name = ?").bind(name).run();
};

export const extendLock = async (db: D1Database, now: Date, name: string, minutes: number) => {
  await db
    .prepare("UPDATE plaid_locks SET expires_at = ? WHERE name = ?")
    .bind(minutesFrom(now, minutes), name)
    .run();
};

export const firstSeen = async (
  db: D1Database,
  deliveryKey: string,
  now: Date,
): Promise<boolean> => {
  await db
    .prepare("DELETE FROM plaid_webhook_seen WHERE seen_at < ?")
    .bind(minutesFrom(now, -REPLAY_MINUTES))
    .run();
  const result = await db
    .prepare("INSERT OR IGNORE INTO plaid_webhook_seen (body_hash, seen_at) VALUES (?, ?)")
    .bind(deliveryKey, now.toISOString())
    .run();
  return result.meta.changes === 1;
};

export const ERASE_LOCK = "erase";
export const ERASE_STARTED = "erase-started";
export const ERASE_DONE = "erase-done";

export const clearOtherLocks = async (db: D1Database) => {
  await db.prepare("DELETE FROM plaid_locks WHERE name NOT LIKE 'erase%'").run();
};

export const unlessErasing = async <T>(
  db: D1Database,
  now: Date,
  write: () => Promise<T>,
): Promise<T | null> => {
  const running = `run:${crypto.randomUUID()}`;
  const marked = await db
    .prepare(
      `INSERT INTO plaid_locks (name, expires_at) SELECT ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM plaid_locks WHERE name = ? AND expires_at > ?)`,
    )
    .bind(running, minutesFrom(now, RUN_MINUTES), ERASE_LOCK, now.toISOString())
    .run();
  if (marked.meta.changes !== 1) return null;
  try {
    return await write();
  } finally {
    await db
      .prepare("DELETE FROM plaid_locks WHERE name = ? OR (name LIKE 'run:%' AND expires_at <= ?)")
      .bind(running, now.toISOString())
      .run();
  }
};

const ALIVE = "erase-alive:";

export const takeDelete = async (db: D1Database, now: Date, minutes: number) => {
  const name = `${ALIVE}${crypto.randomUUID()}`;
  const [, taken] = await db.batch([
    db
      .prepare("DELETE FROM plaid_locks WHERE name LIKE ? AND expires_at <= ?")
      .bind(`${ALIVE}%`, now.toISOString()),
    db
      .prepare(
        `INSERT INTO plaid_locks (name, expires_at) SELECT ?, ?
         WHERE NOT EXISTS (SELECT 1 FROM plaid_locks WHERE name LIKE ?)`,
      )
      .bind(name, minutesFrom(now, minutes), `${ALIVE}%`),
  ]);
  return taken?.meta.changes === 1 ? name : null;
};

export const renewDelete = async (db: D1Database, now: Date, name: string, minutes: number) => {
  await db
    .prepare("UPDATE plaid_locks SET expires_at = ? WHERE name = ? AND expires_at > ?")
    .bind(minutesFrom(now, minutes), name, now.toISOString())
    .run();
};
