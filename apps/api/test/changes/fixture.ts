import type { ChangeActor } from "@finances/core";
import { expect } from "vitest";
import { TRACKED } from "../../src/db/changes/tracked.ts";
import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import { makeAccount, makeCategory, makeTransaction } from "../builders.ts";
import { testD1 } from "../d1.ts";

const LEDGER = TRACKED.filter((t) => t.entity !== "connection").map((t) => t.table);

export const dump = async (db: D1Database, tables = LEDGER) => {
  const out: Record<string, unknown[]> = {};
  for (const table of tables) {
    const rows = (await db.prepare(`SELECT * FROM ${table}`).all<Record<string, unknown>>())
      .results;
    out[table] = rows
      .map(({ updated_at: _, ...rest }) => (table === "accounts" ? rest : { ...rest }))
      .map((r) => JSON.stringify(r))
      .sort();
  }
  return out;
};

export const changeFixture = async (actor?: ChangeActor) => {
  const db = testD1();
  let n = 0;
  const ledger: OverridableLedger = d1Ledger(
    db,
    () => `2030-01-01T00:00:${String(n++ % 60).padStart(2, "0")}Z`,
    () => `id${n++}`,
    actor,
  );
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Household" })]);
  await ledger.upsertTransactions([
    makeTransaction({ id: "t1", merchant: "Corner Market", categoryId: "c1" }),
    makeTransaction({ id: "t2", merchant: "Corner Market", categoryId: null, date: "2026-01-11" }),
    makeTransaction({ id: "t3", merchant: "Bus Line", categoryId: "c1", date: "2026-01-12" }),
  ]);
  await ledger.recordSync({
    source: "plaid",
    ok: true,
    counts: {},
    startedAt: "s",
    finishedAt: "f",
  });
  await db.batch([db.prepare("DELETE FROM change_rows"), db.prepare("DELETE FROM change_batches")]);
  const latest = async () => (await ledger.changes(null, 1)).batches[0];
  const undoLatest = async () => {
    const batch = await latest();
    expect(batch).toBeDefined();
    const outcome = await ledger.undoChange(batch?.id ?? "", false);
    expect(outcome.kind).toBe("done");
    return outcome;
  };
  const expectUndoRestores = async (write: () => Promise<unknown>) => {
    const before = await dump(db);
    await write();
    expect(await dump(db)).not.toEqual(before);
    await undoLatest();
    expect(await dump(db)).toEqual(before);
  };
  return { db, ledger, latest, undoLatest, expectUndoRestores };
};
