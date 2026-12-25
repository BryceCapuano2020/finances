import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { deletionSummary } from "@finances/core";
import { deleteAllRows } from "../db/write/erase.ts";
import { ERASE_LOCK, ERASE_STARTED, isLocked, tryLock, unlock } from "../sources/plaid/locks.ts";
import { emitFor } from "../telemetry/context.ts";

const UNTIL_FINISHED_MINUTES = 1e9;
const ATTEMPTS = 5;
const ATTEMPT_MINUTES = 10;

export interface EraseDeps {
  db: D1Database;
  now: () => Date;
  helpers: OAuthHelpers;
  unlink: (itemId: string) => Promise<void>;
}

export interface Bank {
  itemId: string;
  name: string;
}

export type EraseResult =
  | { status: "busy" }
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

const revokeGrants = async ({ db, helpers, now }: EraseDeps) => {
  const users = await rows<{ userId: string }>(
    db,
    "SELECT DISTINCT user_id AS userId FROM mcp_connections",
  );
  for (const { userId } of users) {
    let cursor: string | undefined;
    do {
      const page = await helpers.listUserGrants(userId, cursor ? { cursor } : {});
      for (const grant of page.items) await helpers.revokeGrant(grant.id, userId);
      cursor = page.cursor;
    } while (cursor);
  }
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

export const eraseData = async (deps: EraseDeps, leaveLinked: string[]): Promise<EraseResult> => {
  const { db, now } = deps;
  if (!(await tryLock(db, now()))) return { status: "busy" };
  let release = false;
  try {
    release = await tryLock(db, now(), ERASE_LOCK, UNTIL_FINISHED_MINUTES);
    if (await otherWriters(db, now())) return { status: "busy" };
    const first = await tryLock(db, now(), ERASE_STARTED, UNTIL_FINISHED_MINUTES);
    const banks = await step(db, "banks", () => unlinkBanks(deps, leaveLinked));
    if (banks.refused.length > 0) {
      if (first && banks.unlinked.length === 0) await unlock(db, ERASE_STARTED);
      return { status: "refused", banks: banks.refused, unlinked: banks.unlinked };
    }
    release = false;
    await step(db, "agents", () => revokeGrants(deps));
    await step(db, "ledger", () => deleteAllRows(db));
    await unlock(db, ERASE_LOCK);
    await unlock(db, ERASE_STARTED);
    emitFor(db, "data.delete", { step: "done", outcome: "ok" });
    return { status: "done", leftLinked: banks.left };
  } finally {
    if (release) await unlock(db, ERASE_LOCK);
    await unlock(db);
  }
};
