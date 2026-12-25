import { deletionSummary } from "@finances/core";
import { deleteAllRows } from "../db/write/erase.ts";
import { heldD1, Superseded } from "../db/write/guarded.ts";
import {
  clearOtherLocks,
  ERASE_DONE,
  ERASE_LOCK,
  ERASE_STARTED,
  extendLock,
  isLocked,
  RUN_MINUTES,
  renewDelete,
  takeDelete,
  tryLock,
  unlock,
} from "../sources/plaid/locks.ts";
import { emitFor } from "../telemetry/context.ts";

const UNTIL_FINISHED_MINUTES = 1e9;
const ALIVE_MINUTES = 1;
const BEAT_MS = 15_000;
const ATTEMPTS = 5;
const ATTEMPT_MINUTES = 10;

export interface EraseDeps {
  db: D1Database;
  now: () => Date;
  kv: KVNamespace;
  unlink: (itemId: string) => Promise<void>;
}

interface Bank {
  itemId: string;
  name: string;
}

export type EraseResult =
  | { status: "busy" }
  | { status: "unfinished" }
  | { status: "refused"; banks: Bank[]; unlinked: string[] }
  | { status: "done"; leftLinked: string[] };

const rows = async <T>(db: D1Database, sql: string) => (await db.prepare(sql).all<T>()).results;

export const erasePreview = async (db: D1Database, now: Date) => {
  const [counts] = await rows<{ transactions: number; accounts: number; banks: number }>(
    db,
    `SELECT (SELECT COUNT(*) FROM transactions) AS transactions,
       (SELECT COUNT(*) FROM accounts) AS accounts,
       (SELECT COUNT(*) FROM plaid_items) AS banks`,
  );
  const connections = await rows<{ revokedAt: string | null }>(
    db,
    "SELECT revoked_at AS revokedAt FROM mcp_connections",
  );
  return {
    figures: deletionSummary({ transactions: 0, accounts: 0, banks: 0, ...counts, connections }),
    unfinished: (await isLocked(db, now, ERASE_STARTED)) || (await isLocked(db, now, ERASE_LOCK)),
  };
};

const otherWriters = async (db: D1Database, now: Date) =>
  (await db
    .prepare(
      "SELECT 1 FROM plaid_locks WHERE expires_at > ? AND name NOT IN ('sync', ?) AND name NOT LIKE 'erase-%'",
    )
    .bind(now.toISOString(), ERASE_LOCK)
    .first()) !== null;

const unlinkBanks = async ({ unlink }: EraseDeps, mine: Held, leaveLinked: string[]) => {
  const banks = await rows<Bank>(
    mine.db,
    "SELECT item_id AS itemId, institution_name AS name FROM plaid_items ORDER BY created_at",
  );
  const refused: Bank[] = [];
  const left: string[] = [];
  const unlinked: string[] = [];
  for (const bank of banks) {
    await mine.still();
    try {
      await unlink(bank.itemId);
      unlinked.push(bank.name);
    } catch (e) {
      console.error("bank refused the unlink", e);
      if (leaveLinked.includes(bank.itemId)) left.push(bank.name);
      else refused.push(bank);
    }
  }
  return { refused, left, unlinked };
};

type Held = ReturnType<typeof heldD1>;

const emptyStore = async (kv: KVNamespace, { still }: Held) => {
  let cursor: string | undefined;
  do {
    const page = await kv.list(cursor ? { cursor } : {});
    for (const { name } of page.keys) {
      await still();
      await kv.delete(name);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
};

const signOutAgents = async ({ kv, now }: EraseDeps, mine: Held) => {
  await emptyStore(kv, mine);
  await mine.db
    .prepare("UPDATE mcp_connections SET revoked_at = ? WHERE revoked_at IS NULL")
    .bind(now().toISOString())
    .run();
};

const step = async <T>(db: D1Database, name: string, run: () => Promise<T>): Promise<T> => {
  try {
    const result = await run();
    emitFor(db, "data.delete", { step: name, outcome: "ok" });
    return result;
  } catch (e) {
    emitFor(db, "data.delete", { step: name, outcome: "error" });
    throw e;
  }
};

export const attemptAllowed = async (db: D1Database, now: Date) => {
  for (let i = 0; i < ATTEMPTS; i++) {
    const slot = `erase-try-${i}`;
    if (await tryLock(db, now, slot, ATTEMPT_MINUTES)) return slot;
  }
  return null;
};

const takeOverFromTheDead = async (db: D1Database, now: Date) => {
  if (!(await isLocked(db, now, ERASE_LOCK))) return;
  await unlock(db);
  const rowsBegan = new Date(now.getTime() + (RUN_MINUTES + 1) * 60_000);
  if (!(await isLocked(db, rowsBegan, ERASE_LOCK))) await unlock(db, ERASE_LOCK);
};

const deleteEverything = async ({ kv }: EraseDeps, mine: Held) => {
  const emptied = await deleteAllRows(mine.db);
  await emptyStore(kv, mine);
  return emptied;
};

const erase = async (deps: EraseDeps, mine: Held, leaveLinked: string[]): Promise<EraseResult> => {
  const { now } = deps;
  const { db } = mine;
  if (!(await tryLock(db, now(), "sync", RUN_MINUTES))) return { status: "busy" };
  let syncHeld = true;
  let release = false;
  try {
    if (await otherWriters(db, now())) return { status: "busy" };
    release = await tryLock(db, now(), ERASE_LOCK, RUN_MINUTES);
    if (await otherWriters(db, now())) return { status: "busy" };
    const first = await tryLock(db, now(), ERASE_STARTED, UNTIL_FINISHED_MINUTES);
    const banks = await step(deps.db, "banks", () => unlinkBanks(deps, mine, leaveLinked));
    if (banks.refused.length > 0) {
      if (first && banks.unlinked.length === 0) await unlock(db, ERASE_STARTED);
      return { status: "refused", banks: banks.refused, unlinked: banks.unlinked };
    }
    await step(deps.db, "agents", () => signOutAgents(deps, mine));
    await extendLock(db, now(), ERASE_LOCK, UNTIL_FINISHED_MINUTES);
    release = false;
    if (!(await step(deps.db, "ledger", () => deleteEverything(deps, mine))))
      return { status: "unfinished" };
    await tryLock(db, now(), ERASE_DONE, 0);
    await clearOtherLocks(db);
    syncHeld = false;
    await unlock(db, ERASE_LOCK);
    await unlock(db, ERASE_STARTED);
    emitFor(deps.db, "data.delete", { step: "done", outcome: "ok" });
    return { status: "done", leftLinked: banks.left };
  } finally {
    if (release) await unlock(db, ERASE_LOCK);
    if (syncHeld) await unlock(db);
  }
};

export const eraseData = async (deps: EraseDeps, leaveLinked: string[]): Promise<EraseResult> => {
  const { db, now } = deps;
  const name = await takeDelete(db, now(), ALIVE_MINUTES);
  if (!name) return { status: "busy" };
  const beat = setInterval(() => {
    renewDelete(db, now(), name, ALIVE_MINUTES).catch(() => {});
  }, BEAT_MS);
  const mine = heldD1(db, name, now);
  try {
    await takeOverFromTheDead(mine.db, now());
    return await erase(deps, mine, leaveLinked);
  } catch (e) {
    if (e instanceof Superseded) return { status: "busy" };
    throw e;
  } finally {
    clearInterval(beat);
    await unlock(db, name);
  }
};
