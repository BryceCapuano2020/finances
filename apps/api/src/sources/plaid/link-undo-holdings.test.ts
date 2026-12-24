import { expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "../../../test/plaid/fake.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { plaidRoutes } from "./routes.ts";
import { syncRuns } from "./runs.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const failing = (db: D1Database, when: string) =>
  new Proxy(db, {
    get(target, prop) {
      if (prop === "batch")
        return async (statements: D1PreparedStatement[]) => {
          const hit = statements.some((s) =>
            String((s as unknown as { sql: string }).sql).includes(when),
          );
          return target.batch(
            hit
              ? [...statements, target.prepare("INSERT INTO no_such_table VALUES (1)")]
              : statements,
          );
        };
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

const world = async () => worldOn(testD1());

const worldOn = async (db: D1Database) => {
  const fake = fakePlaid();
  const exec = executionCtx();
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
  const send = async (path: string, body: unknown, onDb: D1Database = db) => {
    const res = await routes.request(
      path,
      {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json" },
      },
      plaidEnv(onDb),
      exec.ctx,
    );
    await exec.done();
    return res;
  };
  await send("/exchange", { public_token: "p", institution_name: "Test Bank" });
  const before = await everything(db);
  expect((await send("/items/item-1/confirm", { matches: {} })).status).toBe(202);
  return { db, send, before, linked: await everything(db) };
};

const everything = async (db: D1Database) => ({
  tables: await dump(db),
  holdings: (await db.prepare("SELECT * FROM holdings ORDER BY account_id, symbol").all()).results,
  transactions: (await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>())
    ?.n,
});

const plaidRows = async (db: D1Database) => ({
  item: await db
    .prepare("SELECT status, cursor, link_error FROM plaid_items WHERE item_id = 'item-1'")
    .first(),
  itemAccounts: (await db.prepare("SELECT * FROM plaid_item_accounts ORDER BY account_id").all())
    .results,
  rawAccounts: (await db.prepare("SELECT * FROM plaid_raw_accounts ORDER BY account_id").all())
    .results,
  rawTransactions: (
    await db.prepare("SELECT * FROM plaid_raw_transactions ORDER BY transaction_id").all()
  ).results,
});

const itemState = (db: D1Database) =>
  db.prepare("SELECT status, cursor FROM plaid_items WHERE item_id = 'item-1'").first();

it("undoes a link with synced holdings, and redo restores every row", async () => {
  const { db, send, before, linked } = await world();
  expect(linked.holdings).toHaveLength(2);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect(await everything(db)).toEqual(before);
  expect(await itemState(db)).toEqual({ status: "preview", cursor: null });
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const undoBatches = await db
    .prepare("SELECT id FROM change_batches WHERE undoes IS NOT NULL ORDER BY seq DESC")
    .all<{ id: string }>();
  for (const { id } of undoBatches.results) await ledger.undoChange(id, false);
  expect(await everything(db)).toEqual(linked);
});

it("leaves everything as it was when the undo write fails", async () => {
  const { db, send, linked } = await world();
  const res = await send(
    "/runs/link:item-1/undo",
    {},
    failing(db, "plaid_items SET status = 'preview'"),
  );
  expect(res.status).toBe(500);
  expect(await everything(db)).toEqual(linked);
  expect(await itemState(db)).toEqual({ status: "live", cursor: "cursor-2" });
  const undone = await db
    .prepare("SELECT COUNT(*) AS n FROM plaid_sync_runs WHERE undone_at IS NOT NULL")
    .first<{ n: number }>();
  expect(undone?.n).toBe(0);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
});

it("finishes an item the old undo left half undone", async () => {
  const { db, send, before } = await world();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const runs = syncRuns(db);
  for (const run of await runs.pending("item-1")) {
    await ledger.undoSession(run.id, { allowSync: true });
    await runs.markUndone(run.id, NOW.toISOString());
  }
  const half = await everything(db);
  expect(half.transactions).toBe(0);
  expect(half.holdings).toHaveLength(2);
  expect(await itemState(db)).toEqual({ status: "live", cursor: "cursor-2" });
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect(await everything(db)).toEqual(before);
  expect(await itemState(db)).toEqual({ status: "preview", cursor: null });
  expect((await send("/items/item-1/confirm", { matches: {} })).status).toBe(202);
  expect((await everything(db)).holdings).toHaveLength(2);
});

it("removes raw rows on undo, and redo restores the item, its accounts and raw rows", async () => {
  const db = testD1();
  const { send } = await worldOn(db);
  const linked = await plaidRows(db);
  expect(linked.item).toMatchObject({ status: "live" });
  expect(linked.itemAccounts.length).toBeGreaterThan(0);
  expect(linked.rawAccounts.length).toBeGreaterThan(0);
  expect(linked.rawTransactions.length).toBeGreaterThan(0);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect(await plaidRows(db)).toEqual({
    item: { status: "preview", cursor: null, link_error: null },
    itemAccounts: [],
    rawAccounts: [],
    rawTransactions: [],
  });
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const undoBatches = await db
    .prepare("SELECT id FROM change_batches WHERE undoes IS NOT NULL ORDER BY seq DESC")
    .all<{ id: string }>();
  for (const { id } of undoBatches.results) await ledger.undoChange(id, false);
  expect(await plaidRows(db)).toEqual(linked);
});

const redoAll = async (db: D1Database) => {
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const undoBatches = await db
    .prepare(
      "SELECT id FROM change_batches WHERE undoes IS NOT NULL AND undone_by IS NULL ORDER BY seq DESC",
    )
    .all<{ id: string }>();
  for (const { id } of undoBatches.results) await ledger.undoChange(id, false);
};

it("does not bring back connection rows of a discarded item on redo", async () => {
  const db = testD1();
  const { send } = await worldOn(db);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect((await send("/items/item-1/discard", {})).status).toBe(200);
  await redoAll(db);
  expect(await plaidRows(db)).toEqual({
    item: null,
    itemAccounts: [],
    rawAccounts: [],
    rawTransactions: [],
  });
});

it("undoes a link again after a redo", async () => {
  const db = testD1();
  const { send, before } = await worldOn(db);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  await redoAll(db);
  expect(await itemState(db)).toMatchObject({ status: "live" });
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect(await itemState(db)).toEqual({ status: "preview", cursor: null });
  expect(await plaidRows(db)).toMatchObject({ itemAccounts: [], rawAccounts: [] });
  expect((await everything(db)).tables).toEqual(before.tables);
});

it("forgets how far back deposits were known when the link is undone", async () => {
  const { db, send } = await world();
  const known = async () =>
    (
      await db
        .prepare("SELECT 1 FROM plaid_account_listings WHERE deposits_known_since IS NOT NULL")
        .all()
    ).results.length;
  expect(await known()).toBeGreaterThan(0);
  expect((await send("/runs/link:item-1/undo", {})).status).toBe(200);
  expect(await known()).toBe(0);
});
