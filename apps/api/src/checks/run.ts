import {
  type AccountType,
  type Alert,
  addDays,
  alertChanges,
  BANK_ID_PREFIX,
  type BalanceSnapshot,
  checkAlerts,
  duplicateCounts,
  isDailyCheckRun,
  opaqueRef,
  SINGLE_TENANT,
  syncAlerts,
  tieOutOutcome,
  todayIso,
} from "@finances/core";
import { type DuplicateReads, neverPostedRows } from "../duplicates/pairing.ts";
import { emitFor } from "../telemetry/context.ts";
import { closeQuietAlerts } from "./closing.ts";

const DUPLICATE_DAYS = 30;
const SNAPSHOT_DAYS = 45;

export interface CheckRun {
  db: D1Database;
  ledger: DuplicateReads;
  at: Date;
  timeZone: string | undefined;
}

interface Account {
  id: string;
  source: string;
  type: AccountType;
  status: string | null;
  error: string | null;
  lastSyncedAt: string | null;
  unlisted: string | null;
}

const rows = async <T>(db: D1Database, sql: string, ...params: string[]) =>
  (
    await db
      .prepare(sql)
      .bind(...params)
      .all<T>()
  ).results;

const movedDates = async ({ db, timeZone }: CheckRun, since: string) => {
  const moves = await rows<{ from: string; to: string; at: string }>(
    db,
    `SELECT json_extract(r.before_json, '$.account_id') AS "from",
       json_extract(r.after_json, '$.account_id') AS "to", b.at
     FROM change_batches b JOIN change_rows r ON r.batch_id = b.id
     WHERE b.at >= ?1 AND r.tbl = 'transactions' AND "from" <> "to"
       AND instr(json_extract(r.key_json, '$[0]'), ?2) = 1
     ORDER BY b.at`,
    since,
    BANK_ID_PREFIX,
  );
  return new Map(
    moves.flatMap(({ from, to, at }) => {
      const day = todayIso(new Date(at), timeZone);
      return [
        [from, day],
        [to, day],
      ];
    }),
  );
};

const checkAccounts = async (run: CheckRun): Promise<Alert[]> => {
  const { db, ledger, at, timeZone } = run;
  const today = todayIso(at, timeZone);
  const since = addDays(today, -SNAPSHOT_DAYS);
  const accounts = await rows<Account>(
    db,
    `SELECT a.id, a.source, a.type, i.status, i.error, i.last_synced_at AS lastSyncedAt,
       a.bank_last_reported_on AS unlisted
     FROM accounts a
     LEFT JOIN plaid_item_accounts m ON m.account_id = a.id
     LEFT JOIN plaid_items i ON i.item_id = m.item_id
     WHERE a.closed_on IS NULL AND a.type <> 'investment'
       AND (a.source = 'plaid' OR EXISTS
         (SELECT 1 FROM plaid_account_links l WHERE l.monarch_account_id = a.id))`,
  );
  const snapshots = await rows<BalanceSnapshot & { accountId: string }>(
    db,
    `SELECT account_id AS accountId, date, balance_cents AS balanceCents,
       posted_cents AS postedCents, pending_cents AS pendingCents
     FROM check_snapshots WHERE date >= ?1 ORDER BY date`,
    since,
  );
  const moved = await movedDates(run, since);
  const duplicates = duplicateCounts(
    await ledger.duplicateRows(accounts.map((a) => a.id)),
    await ledger.mergedImports(),
    await ledger.importedRanges(),
    await neverPostedRows(ledger),
    addDays(today, -DUPLICATE_DAYS),
  );
  const results = accounts.map((a) => {
    const tieOut = tieOutOutcome({
      today,
      type: a.type,
      feed: {
        live: a.status === "live",
        error: a.error !== null,
        unlisted: a.unlisted !== null,
        syncedOn: a.lastSyncedAt && todayIso(new Date(a.lastSyncedAt), timeZone),
      },
      movedOn: moved.get(a.id) ?? null,
      snapshots: snapshots.filter((s) => s.accountId === a.id),
    });
    const { sure, likely } = duplicates.get(a.id) ?? { sure: 0, likely: 0 };
    const ids = { tenant: SINGLE_TENANT, accountRef: opaqueRef(a.id) };
    emitFor(db, "check.tie_out", { ...ids, outcome: tieOut });
    emitFor(db, "check.duplicates", { ...ids, sure, likely });
    const banked = a.status ? a.status === "live" : a.source !== "plaid";
    return { accountId: a.id, tieOut, sure, banked };
  });
  return checkAlerts(results.filter((r) => r.banked));
};

const checkSync = async ({ db, at }: CheckRun, threw: boolean) =>
  syncAlerts({
    now: at,
    items: await rows(
      db,
      `SELECT item_id AS id, error, last_synced_at AS lastSyncedAt, created_at AS createdAt
       FROM plaid_items WHERE status = 'live'`,
    ),
    runs: (
      await rows<{ source: string; ok: number; finishedAt: string }>(
        db,
        `SELECT source, ok, finished_at AS finishedAt FROM sync_runs
         WHERE id IN (SELECT MAX(id) FROM sync_runs GROUP BY source)`,
      )
    ).map((r) => ({ ...r, ok: r.ok === 1 })),
    threw,
  });

const raiseAlerts = async ({ db, at }: CheckRun, found: Alert[]) => {
  await closeQuietAlerts(db).run();
  const open = await rows<Pick<Alert, "kind" | "subject">>(
    db,
    "SELECT kind, subject FROM check_alerts",
  );
  const { raise, clear } = alertChanges(open, found);
  for (const { kind, subject } of clear)
    await db
      .prepare("DELETE FROM check_alerts WHERE kind = ? AND subject = ?")
      .bind(kind, subject)
      .run();
  for (const { kind, subject, count } of raise) {
    const added = await db
      .prepare("INSERT OR IGNORE INTO check_alerts (kind, subject, raised_at) VALUES (?, ?, ?)")
      .bind(kind, subject, at.toISOString())
      .run();
    if (!added.meta.changes) continue;
    emitFor(db, "alert.raised", { tenant: SINGLE_TENANT, kind, ref: opaqueRef(subject), count });
    console.error(new Error(`alert:${kind}`));
  }
};

const check = async (run: CheckRun, threw: boolean) => {
  const failed = (e: unknown): Alert[] => {
    console.error("daily checks failed", e);
    return [];
  };
  const daily = isDailyCheckRun(run.at, run.timeZone) ? await checkAccounts(run).catch(failed) : [];
  await raiseAlerts(run, [...(await checkSync(run, threw)), ...daily]).catch(failed);
};

export const syncThenCheck = async (run: CheckRun, sync: () => Promise<unknown>) => {
  let threw = true;
  try {
    await sync();
    threw = false;
  } finally {
    await check(run, threw).catch((e: unknown) => console.error("daily checks failed", e));
  }
};
