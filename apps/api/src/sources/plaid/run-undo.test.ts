import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv, seedItem } from "../../../test/plaid/fake.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { d1Ledger } from "../../db/ledger.ts";
import type { PlaidApi } from "./client.ts";
import type { PlaidItem } from "./items.ts";
import { plaidRoutes } from "./routes.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { SYNC_ACTOR } from "./writes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");
const RUN = "run-1";

const bankPage =
  (count: number): PlaidApi =>
  async () =>
    ({
      added: Array.from({ length: count }, (_, i) => plaidTx(`t${i}`, { amount: i + 1 })),
      modified: [],
      removed: [],
      next_cursor: "after",
      has_more: false,
    }) as never;

const countingBatches = (db: D1Database, failFirst = false) => {
  const calls = { batches: 0, fail: failFirst };
  const wrapped = new Proxy(db, {
    get(target, prop) {
      if (prop === "batch")
        return async (statements: D1PreparedStatement[]) => {
          calls.batches += 1;
          if (calls.fail) {
            calls.fail = false;
            throw new Error("D1 write failed");
          }
          return target.batch(statements);
        };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { wrapped, calls };
};

const syncedRun = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const ledger = d1Ledger(db, () => NOW.toISOString(), undefined, SYNC_ACTOR);
  await ledger.upsertAccounts([makeAccount({ id: "plaid:acc_chk", externalId: "acc_chk" })]);
  const before = await dump(db);
  const item = (await items.get("item-1")) as PlaidItem;
  await syncItemTransactions(
    {
      api: bankPage(450),
      db,
      items,
      runs: syncRuns(db),
      ledger,
      now: () => NOW.toISOString(),
      newId: () => RUN,
    },
    item,
  );
  const chunks = await db
    .prepare("SELECT COUNT(*) AS n FROM change_batches WHERE session_id = ?")
    .bind(RUN)
    .first<{ n: number }>();
  expect(chunks?.n).toBe(3);
  return { db, before, synced: await dump(db) };
};

const undoOnce = async (db: D1Database) => {
  const routes = plaidRoutes({ fetch: fakePlaid().fetchFn, now: () => NOW });
  const exec = executionCtx();
  const res = await routes.request(
    `/runs/${RUN}/undo`,
    { method: "POST", body: "{}", headers: { "content-type": "application/json" } },
    plaidEnv(db),
    exec.ctx,
  );
  await exec.done();
  return res;
};

const runState = (db: D1Database) =>
  Promise.all([
    db.prepare("SELECT undone_at FROM plaid_sync_runs WHERE id = ?").bind(RUN).first(),
    db.prepare("SELECT status, cursor FROM plaid_items WHERE item_id = 'item-1'").first(),
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM change_batches WHERE session_id = ? AND undone_by IS NULL",
      )
      .bind(RUN)
      .first<{ n: number }>(),
  ]);

it("undoes every batch of a 3 batch sync in one call and one write", async () => {
  const { db, before } = await syncedRun();
  const { wrapped, calls } = countingBatches(db);
  const res = await undoOnce(wrapped);
  expect(res.status).toBe(200);
  expect(calls.batches).toBe(1);
  expect(await dump(db)).toEqual(before);
  const [run, item, pending] = await runState(db);
  expect(run).toEqual({ undone_at: NOW.toISOString() });
  expect(item).toEqual({ status: "paused", cursor: null });
  expect(pending?.n).toBe(0);
  expect((await undoOnce(db)).status).toBe(409);
});

it("closes the alerts of the bank the undo pauses", async () => {
  const { db } = await syncedRun();
  await db.prepare("INSERT INTO check_alerts VALUES ('item_error', 'item-1', '2030-11-01')").run();
  expect((await undoOnce(db)).status).toBe(200);
  const open = await db.prepare("SELECT COUNT(*) AS n FROM check_alerts").first<{ n: number }>();
  expect(open?.n).toBe(0);
});

it("changes nothing when the undo write fails, so one retry undoes the whole run", async () => {
  const { db, before, synced } = await syncedRun();
  const { wrapped } = countingBatches(db, true);
  expect((await undoOnce(wrapped)).status).toBe(500);
  expect(await dump(db)).toEqual(synced);
  const [run, item, pending] = await runState(db);
  expect(run).toEqual({ undone_at: null });
  expect(item).toEqual({ status: "live", cursor: "after" });
  expect(pending?.n).toBe(3);
  expect((await undoOnce(db)).status).toBe(200);
  expect(await dump(db)).toEqual(before);
});

it("leaves the cursor and the run alone when every row was edited since", async () => {
  const { db } = await syncedRun();
  await db.prepare("UPDATE transactions SET amount_cents = amount_cents - 7").run();
  const edited = await dump(db);
  const res = await undoOnce(db);
  expect(res.status).toBe(409);
  expect(await res.json()).toMatchObject({
    error: expect.stringContaining("Nothing was restored"),
  });
  expect(await dump(db)).toEqual(edited);
  const [run, item, pending] = await runState(db);
  expect(run).toEqual({ undone_at: null });
  expect(item).toEqual({ status: "live", cursor: "after" });
  expect(pending?.n).toBe(3);
});
