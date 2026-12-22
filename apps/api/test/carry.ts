import type { RecurringStream } from "@finances/core";
import { d1Ledger } from "../src/db/ledger.ts";
import { ledgerRoutes } from "../src/routes/ledger.ts";
import { runSync } from "../src/sync.ts";
import { makeAccount, makeCategory, makeStream, makeTransaction } from "./builders.ts";
import { testD1 } from "./d1.ts";

export const monthly = (name: string, day: string, months: string[], cents: number) =>
  months.map((month) =>
    makeTransaction({
      id: `${name}-${month}-${day}`,
      date: `${month}-${day}`,
      amountCents: cents,
      merchant: name,
      rawDescription: name.toUpperCase(),
    }),
  );

export const RECENT = ["2029-11", "2029-12", "2030-01"];

/** A household from before the schedule: streams and decisions only. */
export const carryFixture = async () => {
  const db = testD1();
  const clock = { at: "2030-02-01T12:00:00.000Z" };
  let n = 0;
  const ledger = d1Ledger(
    db,
    () => clock.at,
    () => `id${n++}`,
  );
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory()]);
  const app = ledgerRoutes(() => ledger);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const stream = (over: Partial<RecurringStream> & { id: string }) =>
    ledger.replaceRecurring("monarch", [makeStream({ categoryId: "c1", ...over })]);
  const decide = (key: string, decision: "confirmed" | "rejected", at: string) =>
    db
      .prepare(
        `INSERT INTO recurring_decisions (stream_key, decision, decided_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(stream_key) DO UPDATE SET decision = ?2, decided_at = ?3`,
      )
      .bind(key, decision, at)
      .run();
  const rows = async () =>
    (await db.prepare("SELECT * FROM schedule_entries ORDER BY id").all<Record<string, any>>())
      .results;
  const sync = () => runSync(ledger, [], clock.at.slice(0, 10), () => clock.at);
  return { db, ledger, clock, send, stream, decide, rows, sync };
};
