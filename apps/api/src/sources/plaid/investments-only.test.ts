import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import {
  executionCtx,
  fakePlaid,
  plaidEnv,
  plaidError,
  plaidLedger,
  seedItem,
} from "../../../test/plaid/fake.ts";
import { plaidRoutes } from "./routes.ts";
import { plaidSource } from "./source.ts";

const now = () => new Date("2030-11-10T12:00:00Z");
const investmentsOnly = () =>
  fakePlaid({
    "/transactions/sync": plaidError("PRODUCTS_NOT_SUPPORTED"),
    "/item/get": {
      item: { item_id: "item-1", products: ["investments"], institution_id: "ins_test" },
    },
  });

it("shows an investments-only link as ready without ever asking for bank history", async () => {
  const db = testD1();
  const items = await seedItem(db, { status: "preview" });
  const fake = investmentsOnly();
  const routes = plaidRoutes({ fetch: fake.fetchFn, now });
  const list = async () => {
    const exec = executionCtx();
    await routes.request("/items", {}, plaidEnv(db), exec.ctx);
    await exec.done();
  };
  await list();
  await list();
  expect((await items.list())[0]).toMatchObject({ historyReady: true });
  expect(fake.seen.map((s) => s.path)).not.toContain("/transactions/sync");
});

it("makes the same Plaid calls on every sync of an investments-only bank", async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  const fake = investmentsOnly();
  const source = plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now });
  const calls = async () => {
    fake.seen.length = 0;
    await items.requestSync("item-1", now().toISOString());
    expect(await source.sync(ledger, "")).toMatchObject({ ok: true });
    return fake.seen.map((s) => s.path).filter((p) => !p.startsWith("/institutions/"));
  };
  const every = ["/accounts/get", "/investments/holdings/get", "/investments/transactions/get"];
  expect(await calls()).toEqual(["/accounts/get", "/item/get", ...every.slice(1)]);
  expect(await calls()).toEqual(every);
});

it("readies a bank although another one's lookup fails", async () => {
  const db = testD1();
  const items = await seedItem(db, { status: "preview" });
  await seedItem(db, { status: "preview", itemId: "item-2", institutionId: "ins_2" });
  let asked = 0;
  const fake = fakePlaid({
    "/item/get": () =>
      asked++
        ? { item: { item_id: "item-2", products: ["investments"] } }
        : plaidError("INTERNAL_SERVER_ERROR", 500),
  });
  const exec = executionCtx();
  const routes = plaidRoutes({ fetch: fake.fetchFn, now });
  await routes.request("/items", {}, plaidEnv(db), exec.ctx);
  await exec.done();
  expect((await items.list()).filter((i) => i.historyReady)).toHaveLength(1);
});

it("asks again for an empty product list instead of keeping it", async () => {
  const db = testD1();
  const items = await seedItem(db, { status: "preview" });
  const fake = fakePlaid({ "/item/get": { item: { item_id: "item-1", products: [] } } });
  const routes = plaidRoutes({ fetch: fake.fetchFn, now });
  const list = async () => {
    const exec = executionCtx();
    await routes.request("/items", {}, plaidEnv(db), exec.ctx);
    await exec.done();
  };
  await list();
  await list();
  expect((await items.list())[0]).toMatchObject({ historyReady: false });
  expect(await items.get("item-1")).toMatchObject({ products: null });
  expect(fake.seen.filter((s) => s.path === "/item/get")).toHaveLength(2);
});
