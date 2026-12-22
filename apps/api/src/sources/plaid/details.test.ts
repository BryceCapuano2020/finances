import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidEnv, plaidLedger, seedItem } from "../../../test/plaid/fake.ts";
import { plaidTx, richTx } from "../../../test/plaid/rows.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { ledgerRoutes } from "../../routes/ledger.ts";
import { type PlaidApi, PlaidError } from "./client.ts";
import { bankDetails } from "./details.ts";
import type { PlaidTransaction } from "./map.ts";
import { syncRuns } from "./runs.ts";
import { plaidSource } from "./source.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { SYNC_ACTOR } from "./writes.ts";

const STAMP = "2030-11-10T12:00:00.000Z";

const page = (over: Record<string, unknown> = {}) => ({
  added: [],
  modified: [],
  removed: [],
  next_cursor: "after",
  has_more: false,
  ...over,
});

const setup = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const ledger = d1Ledger(db, () => STAMP, undefined, SYNC_ACTOR);
  await ledger.upsertAccounts([makeAccount({ id: "plaid:acc_chk", externalId: "acc_chk" })]);
  const bodies: Record<string, unknown>[] = [];
  const apiFor = (history: PlaidTransaction[]): PlaidApi => {
    const fake = fakePlaid({
      "/transactions/sync": (body: Record<string, unknown>) => {
        bodies.push(body);
        return body.cursor ? page({ next_cursor: "later" }) : page({ added: history });
      },
    });
    return async (path, body) => {
      const res = await fake.fetchFn(`https://sandbox.plaid.com${path}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new PlaidError(String(json.error_code), "failed", res.status);
      return json as never;
    };
  };
  let n = 0;
  const run = async (api: PlaidApi) =>
    syncItemTransactions(
      {
        api,
        db,
        items,
        runs: syncRuns(db),
        ledger,
        now: () => STAMP,
        newId: () => `run-${++n}`,
      },
      (await items.get("item-1")) as never,
    );
  const row = (id: string) =>
    db.prepare("SELECT * FROM transactions WHERE id = ?").bind(id).first<Record<string, unknown>>();
  const raw = async () =>
    (
      await db
        .prepare("SELECT transaction_id, json, updated_at FROM plaid_raw_transactions ORDER BY 1")
        .all<{ transaction_id: string; json: string; updated_at: string }>()
    ).results;
  return { db, items, ledger, apiFor, run, row, raw, bodies };
};

it("maps every field Plaid sends into compact columns", () => {
  expect(bankDetails(richTx("t1"))).toEqual({
    authorized_date: "2030-11-01",
    authorized_datetime: "2030-11-01T09:15:00Z",
    datetime: "2030-11-02T03:00:00Z",
    location_json: '{"city":"Springfield","region":"XX","country":"US","lat":12.5,"lon":-45.25}',
    payment_channel: "in store",
    merchant_entity_id: "ent_grocer",
    website: "grocer.example.test",
    counterparty_type: "merchant",
    counterparty_logo_url: "https://logos.example.test/cp.png",
    counterparty_website: "cp.example.test",
    category_primary: "FOOD_AND_DRINK",
    original_description: "CORNER GROCER #12 SPRINGFIELD XX",
  });
  expect(Object.values(bankDetails(plaidTx("t2"))).every((v) => v === null)).toBe(true);
});

it("stores the columns and the raw JSON on sync, and asks for the original description", async () => {
  const { apiFor, run, row, raw, bodies } = await setup();
  const tx = richTx("t1");
  await run(apiFor([tx]));
  expect(bodies[0]?.options).toEqual({ include_original_description: true });
  expect(await row("plaid:t1")).toMatchObject({
    date: "2030-11-01",
    authorized_date: "2030-11-01",
    payment_channel: "in store",
    merchant_entity_id: "ent_grocer",
    website: "grocer.example.test",
    category_primary: "FOOD_AND_DRINK",
    provider_category: "FOOD_AND_DRINK_GROCERIES",
    counterparty_type: "merchant",
    original_description: "CORNER GROCER #12 SPRINGFIELD XX",
  });
  const stored = await raw();
  expect(stored.map((r) => r.transaction_id)).toEqual(["plaid:t1"]);
  expect(JSON.parse(stored[0]?.json ?? "")).toEqual(tx);
});

it("backfills old rows once, keeping user edits and removed rows out", async () => {
  const { db, items, ledger, apiFor, run, row, raw, bodies } = await setup();
  await run(apiFor([plaidTx("t1"), plaidTx("t2")]));
  await ledger.setOverride("plaid:t1", { notes: "split" });
  await db.prepare("DELETE FROM transactions WHERE id = 'plaid:t2'").run();
  await db
    .prepare(
      "INSERT INTO removed_bank_rows (transaction_id, account_id) VALUES ('plaid:t2', 'plaid:acc_chk')",
    )
    .run();
  await db.prepare("UPDATE plaid_items SET dated_by_purchase = 0, cursor = 'after'").run();
  bodies.length = 0;

  const history = [richTx("t1"), richTx("t2")];
  await run(apiFor(history));
  expect(bodies.map((b) => b.cursor ?? null)).toEqual(["after", null]);
  expect(await row("plaid:t1")).toMatchObject({
    payment_channel: "in store",
    website: "grocer.example.test",
  });
  expect(await row("plaid:t2")).toBeNull();
  const override = await db
    .prepare("SELECT notes FROM transaction_overrides WHERE transaction_id = 'plaid:t1'")
    .first<{ notes: string }>();
  expect(override?.notes).toBe("split");
  expect((await items.get("item-1"))?.datedByPurchase).toBe(true);
  expect((await raw()).map((r) => r.transaction_id)).toEqual(["plaid:t1", "plaid:t2"]);

  const batchesBefore = await db
    .prepare("SELECT COUNT(*) AS n FROM change_batches")
    .first<{ n: number }>();
  bodies.length = 0;
  await run(apiFor(history));
  expect(bodies.map((b) => b.cursor ?? null)).toEqual(["later"]);
  const batchesAfter = await db
    .prepare("SELECT COUNT(*) AS n FROM change_batches")
    .first<{ n: number }>();
  expect(batchesAfter?.n).toBe(batchesBefore?.n);
});

it("rewrites raw JSON only when it changes", async () => {
  const { db, apiFor, run, raw } = await setup();
  await run(apiFor([richTx("t1")]));
  await db.prepare("UPDATE plaid_raw_transactions SET updated_at = 'old'").run();
  await db.prepare("UPDATE plaid_items SET cursor = NULL").run();
  await run(apiFor([richTx("t1")]));
  expect((await raw())[0]?.updated_at).toBe("old");
  await db.prepare("UPDATE plaid_items SET cursor = NULL").run();
  await run(apiFor([richTx("t1", { payment_channel: "online" })]));
  expect((await raw())[0]?.updated_at).toBe(STAMP);
});

it("stores account details and raw account JSON on every sync", async () => {
  const db = testD1();
  const fake = fakePlaid();
  await seedItem(db);
  const { ledger } = plaidLedger(db);
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => new Date(STAMP) });
  await source.sync(ledger, "2030-10-01");
  const account = (id: string) =>
    db.prepare("SELECT * FROM accounts WHERE id = ?").bind(id).first<Record<string, unknown>>();
  expect(await account("plaid:acc_chk")).toMatchObject({
    available_cents: 120_000,
    credit_limit_cents: null,
    persistent_account_id: "persist-chk",
  });
  expect(await account("plaid:acc_card")).toMatchObject({
    available_cents: 67_890,
    credit_limit_cents: 100_000,
  });
  const raws = await db
    .prepare("SELECT account_id, json FROM plaid_raw_accounts ORDER BY 1")
    .all<{ account_id: string; json: string }>();
  expect(raws.results).toHaveLength(6);
  expect(JSON.parse(raws.results[0]?.json ?? "").account_id).toBe("acc_brk");
});

it("keeps a row deleted from the panel gone after the next sync, until Undo", async () => {
  const { db, apiFor, run, row } = await setup();
  const history = [plaidTx("t1"), plaidTx("t2")];
  await run(apiFor(history));
  // A person's ledger, not the sync's: a sync run can only be undone as a whole.
  const person = d1Ledger(db, () => STAMP);
  const app = ledgerRoutes(() => person);
  const res = await app.request("/transactions", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids: ["plaid:t2"], unlink: true }),
  });
  const { changeId } = (await res.json()) as { changeId: string };
  await db.prepare("UPDATE plaid_items SET cursor = NULL").run();
  await run(apiFor(history));
  expect(await row("plaid:t1")).not.toBeNull();
  expect(await row("plaid:t2")).toBeNull();
  await app.request(`/changes/${changeId}/undo`, { method: "POST" });
  expect(await row("plaid:t2")).not.toBeNull();
});
