import { deletionSummary } from "@finances/core";
import { deleteAllRows } from "../db/write/erase.ts";
import {
  clearOtherLocks,
  ERASE_ALIVE,
  ERASE_DONE,
  ERASE_LOCK,
  ERASE_STARTED,
  extendLock,
  isLocked,
  RUN_MINUTES,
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

const unlinkBanks = async ({ db, unlink }: EraseDeps, leaveLinked: string[]) => {
  const banks = await rows<Bank>(
    db,
    "SELECT item_id AS itemId, institution_name AS name FROM plaid_items ORDER BY created_at",
  );
  const refused: Bank[] = [];
  const left: string[] = [];
  const unlinked: string[] = [];
  for (const bank of banks) {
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

const emptyStore = async (kv: KVNamespace) => {
  let cursor: string | undefined;
  do {
    const page = await kv.list(cursor ? { cursor } : {});
    for (const { name } of page.keys) await kv.delete(name);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
};

const signOutAgents = async ({ db, kv, now }: EraseDeps) => {
  await emptyStore(kv);
  await db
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
  for (let i = 0; i < ATTEMPTS; i++)
    if (await tryLock(db, now, `erase-try-${i}`, ATTEMPT_MINUTES)) return true;
  return false;
};

const takeOverFromTheDead = async (db: D1Database, now: Date) => {
  if (!(await isLocked(db, now, ERASE_LOCK))) return;
  await unlock(db);
  const rowsBegan = new Date(now.getTime() + (RUN_MINUTES + 1) * 60_000);
  if (!(await isLocked(db, rowsBegan, ERASE_LOCK))) await unlock(db, ERASE_LOCK);
};

const deleteEverything = async ({ db, kv }: EraseDeps) => {
  const emptied = await deleteAllRows(db);
  await emptyStore(kv);
  return emptied && (await kv.list()).keys.length === 0;
};

const erase = async (deps: EraseDeps, leaveLinked: string[]): Promise<EraseResult> => {
  const { db, now } = deps;
  if (!(await tryLock(db, now(), "sync", RUN_MINUTES))) return { status: "busy" };
  let syncHeld = true;
  let release = false;
  try {
    if (await otherWriters(db, now())) return { status: "busy" };
    release = await tryLock(db, now(), ERASE_LOCK, RUN_MINUTES);
    if (await otherWriters(db, now())) return { status: "busy" };
    const first = await tryLock(db, now(), ERASE_STARTED, UNTIL_FINISHED_MINUTES);
    const banks = await step(db, "banks", () => unlinkBanks(deps, leaveLinked));
    if (banks.refused.length > 0) {
      if (first && banks.unlinked.length === 0) await unlock(db, ERASE_STARTED);
      return { status: "refused", banks: banks.refused, unlinked: banks.unlinked };
    }
    await step(db, "agents", () => signOutAgents(deps));
    await extendLock(db, now(), ERASE_LOCK, UNTIL_FINISHED_MINUTES);
    release = false;
    if (!(await step(db, "ledger", () => deleteEverything(deps)))) return { status: "unfinished" };
    await tryLock(db, now(), ERASE_DONE, 0);
    await clearOtherLocks(db);
    syncHeld = false;
    await unlock(db, ERASE_LOCK);
    await unlock(db, ERASE_STARTED);
    emitFor(db, "data.delete", { step: "done", outcome: "ok" });
    return { status: "done", leftLinked: banks.left };
  } finally {
    if (release) await unlock(db, ERASE_LOCK);
    if (syncHeld) await unlock(db);
  }
};

export const eraseData = async (deps: EraseDeps, leaveLinked: string[]): Promise<EraseResult> => {
  const { db, now } = deps;
  if (!(await tryLock(db, now(), ERASE_ALIVE, ALIVE_MINUTES))) return { status: "busy" };
  const beat = setInterval(() => {
    extendLock(db, now(), ERASE_ALIVE, ALIVE_MINUTES).catch(() => {});
  }, BEAT_MS);
  try {
    await takeOverFromTheDead(db, now());
    return await erase(deps, leaveLinked);
  } finally {
    clearInterval(beat);
    await unlock(db, ERASE_ALIVE);
  }
};
