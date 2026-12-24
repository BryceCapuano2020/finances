import { afterEach, expect, it, vi } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv, plaidLedger, seedItem } from "../../test/plaid/fake.ts";
import { plaidRoutes } from "../sources/plaid/routes.ts";
import { syncThenCheck } from "./run.ts";

const NOW = new Date("2030-11-10T18:00:00Z");

afterEach(() => vi.restoreAllMocks());

const household = async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const db = testD1();
  const items = await seedItem(db);
  await seedItem(db, { itemId: "item-2", institutionId: "ins_two", accessToken: "second" });
  const { ledger } = plaidLedger(db);
  const account = (n: number) =>
    makeAccount({ id: `plaid:${n}`, externalId: `${n}`, source: "plaid", name: `Account ${n}` });
  await ledger.upsertAccounts([account(1), account(2)]);
  const map = (accountId: string, itemId: string) =>
    db.prepare("INSERT INTO plaid_item_accounts VALUES (?, ?)").bind(accountId, itemId).run();
  await map("plaid:1", "item-1");
  await map("plaid:2", "item-2");
  const open = async () =>
    (
      await db
        .prepare("SELECT kind || ' ' || subject AS a FROM check_alerts ORDER BY 1")
        .all<{ a: string }>()
    ).results.map((r) => r.a);
  const raise = (...alerts: [string, string][]) =>
    db.batch(
      alerts.map(([kind, subject]) =>
        db.prepare("INSERT INTO check_alerts VALUES (?, ?, ?)").bind(kind, subject, "2030-11-01"),
      ),
    );
  await raise(
    ["item_error", "item-1"],
    ["tie_out", "plaid:1"],
    ["duplicates", "plaid:1"],
    ["item_error", "item-2"],
    ["tie_out", "plaid:2"],
  );
  for (const id of ["item-1", "item-2"])
    await items.setError(id, "ITEM_LOGIN_REQUIRED", NOW.toISOString());
  const check = (at = NOW) =>
    syncThenCheck({ db, ledger, at, timeZone: "UTC" }, async () => undefined);
  const remove = async () => {
    const routes = plaidRoutes({
      fetch: fakePlaid().fetchFn,
      now: () => NOW,
      ledger: () => ledger,
    });
    const exec = executionCtx();
    const res = await routes.request("/items/item-1", { method: "DELETE" }, plaidEnv(db), exec.ctx);
    expect(res.status).toBe(200);
  };
  return { db, items, ledger, open, raise, check, remove, map };
};

const OTHER = ["item_error item-2", "tie_out plaid:2"];
const BOTH = ["duplicates plaid:1", "item_error item-1", "item_error item-2"];

it("closes every alert of a removed bank at once and keeps the other bank's", async () => {
  const h = await household();
  await h.remove();
  expect(await h.open()).toEqual(OTHER);
});

it("closes the stuck alerts of a paused or removed bank on the next run", async () => {
  const paused = await household();
  await paused.items.setStatus("item-1", "paused", NOW.toISOString());
  await paused.check();
  expect(await paused.open()).toEqual(OTHER);

  const removed = await household();
  await removed.ledger.closeAccounts(["plaid:1"], "2030-11-10");
  await removed.db.prepare("DELETE FROM plaid_item_accounts WHERE item_id = 'item-1'").run();
  await removed.db.prepare("DELETE FROM plaid_items WHERE item_id = 'item-1'").run();
  await removed.check();
  expect(await removed.open()).toEqual(OTHER);
});

it("raises again when a removed bank is linked again and fails", async () => {
  const h = await household();
  await h.remove();
  await h.db.prepare("UPDATE accounts SET closed_on = NULL").run();
  await seedItem(h.db, { itemId: "item-3", accessToken: "third" });
  await h.map("plaid:1", "item-3");
  await h.items.setError("item-3", "ITEM_LOGIN_REQUIRED", NOW.toISOString());
  await h.check();
  expect(await h.open()).toEqual([...OTHER.slice(0, 1), "item_error item-3", OTHER[1]]);
});

it("raises nothing for a removed bank's account reopened by undo", async () => {
  const h = await household();
  await h.remove();
  await h.db.prepare("UPDATE accounts SET closed_on = NULL").run();
  await h.raise(["tie_out", "plaid:1"]);
  await h.check(new Date("2030-11-11T06:00:00Z"));
  await h.check(new Date("2030-11-12T00:00:00Z"));
  expect(await h.open()).toEqual(OTHER);
});

it("keeps a live bank's alerts while its cause stands", async () => {
  const h = await household();
  await h.check();
  expect(await h.open()).toEqual([...BOTH, "tie_out plaid:1", "tie_out plaid:2"]);
});
