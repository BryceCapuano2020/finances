import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { drainRequested } from "./drain.ts";
import { plaidItems } from "./items.ts";
import { tryLock, unlock } from "./locks.ts";
import { tokenVault } from "./vault.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = async () => {
  const db = testD1();
  const items = plaidItems(db, await tokenVault(TOKEN_KEY));
  for (const [itemId, status] of [
    ["item-a", "live"],
    ["item-b", "live"],
    ["item-p", "preview"],
    ["item-z", "paused"],
  ] as const)
    await items.add(
      { itemId, institutionName: itemId, institutionId: null, accessToken: "t", status },
      "2030-11-01T00:00:00Z",
    );
  let tick = 0;
  const clock = () => new Date(NOW.getTime() + tick++ * 1000);
  return { db, items, clock };
};

it("syncs each requested live item once and skips preview and paused items", async () => {
  const { db, items, clock } = await setup();
  for (const id of ["item-a", "item-p", "item-z"])
    await items.requestSync(id, "2030-11-10T00:00:00Z");
  const synced = await drainRequested(db, items, clock, async (id) => id);
  expect(synced).toEqual(["item-a"]);
  expect(await items.nextRequested()).toBeNull();
});

it("drains a request that arrives while a sync runs", async () => {
  const { db, items, clock } = await setup();
  await items.requestSync("item-a", "2030-11-10T00:00:00Z");
  let webhooks = 1;
  const synced = await drainRequested(db, items, clock, async (id) => {
    if (webhooks-- > 0 && !(await tryLock(db, clock()))) {
      await items.requestSync("item-b", "2030-11-10T00:00:01Z");
      await items.requestSync("item-a", "2030-11-10T00:00:02Z");
    }
    return id;
  });
  expect(synced).toEqual(["item-a", "item-b", "item-a"]);
});

it("leaves the request for the running sync when the lock is held", async () => {
  const { db, items, clock } = await setup();
  await tryLock(db, NOW);
  await items.requestSync("item-a", "2030-11-10T00:00:00Z");
  expect(await drainRequested(db, items, clock, async (id) => id)).toBeNull();
  expect((await items.nextRequested())?.itemId).toBe("item-a");
  await unlock(db);
  expect(await drainRequested(db, items, clock, async (id) => id)).toEqual(["item-a"]);
});

it("requests stale live items only", async () => {
  const { db, items } = await setup();
  await items.markSynced("item-b", "2030-11-10T11:00:00Z");
  await items.requestStale("2030-11-10T00:00:00Z", "2030-11-10T12:00:00Z");
  const { results } = await db
    .prepare("SELECT item_id FROM plaid_items WHERE sync_requested_at IS NOT NULL")
    .all<{ item_id: string }>();
  expect(results.map((r) => r.item_id)).toEqual(["item-a"]);
});
