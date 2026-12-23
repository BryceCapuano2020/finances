import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidEnv, plaidLedger } from "../../../test/plaid/fake.ts";
import { tryLock, unlock } from "./locks.ts";
import { plaidRoutes } from "./routes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const setup = () => {
  const db = testD1();
  const { ledger } = plaidLedger(db);
  const routes = plaidRoutes({
    fetch: fakePlaid().fetchFn,
    now: () => NOW,
    ledger: () => ledger,
  });
  const syncing = async () => {
    const res = await routes.request("/items", {}, plaidEnv(db));
    return ((await res.json()) as { syncing?: boolean }).syncing === true;
  };
  return { db, syncing };
};

it("says a sync is running only while one holds the banks", async () => {
  const { db, syncing } = setup();
  expect(await syncing()).toBe(false);
  await tryLock(db, NOW);
  expect(await syncing()).toBe(true);
  await unlock(db);
  expect(await syncing()).toBe(false);
});

it("ignores a lock a crashed sync left behind", async () => {
  const { db, syncing } = setup();
  await tryLock(db, new Date(NOW.getTime() - 11 * 60_000));
  expect(await syncing()).toBe(false);
});

it("ignores a lock that guards something else", async () => {
  const { db, syncing } = setup();
  await tryLock(db, NOW, "link");
  expect(await syncing()).toBe(false);
});
