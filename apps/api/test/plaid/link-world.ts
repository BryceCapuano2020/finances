import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import { plaidConfig } from "../../src/sources/plaid/client.ts";
import { plaidItems } from "../../src/sources/plaid/items.ts";
import { plaidRoutes } from "../../src/sources/plaid/routes.ts";
import { runPlaidSync } from "../../src/sources/plaid/source.ts";
import { makeAccount, makeCategory, makeTransaction } from "../builders.ts";
import { testD1 } from "../d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "./fake.ts";
import { accountsResponse } from "./fixtures.ts";

export const NOW = new Date("2030-11-10T12:00:00Z");
const DAY = 86_400_000;

const dayOf = (i: number) =>
  new Date(Date.UTC(2030, 10, 8) - (i % 300) * DAY).toISOString().slice(0, 10);
const cents = (i: number) => 1_000 + i * 7;

const bankRow = (i: number, account = "acc_chk") => ({
  transaction_id: `tx${i}`,
  account_id: account,
  amount: cents(i) / 100,
  date: dayOf(i),
  name: `SHOP ${i}`,
  merchant_name: `Shop ${i}`,
  pending: false,
});

export const linkWorld = async (rows: number) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  await ledger.upsertCategories([makeCategory({ id: "food", name: "Food" })]);
  await ledger.upsertAccounts([
    makeAccount({
      id: "monarch:m1",
      externalId: "m1",
      name: "Everyday Checking",
      institution: "Test Bank",
      balanceCents: 123_456,
    }),
  ]);
  await ledger.upsertTransactions([
    ...Array.from({ length: rows }, (_, i) =>
      makeTransaction({
        id: `monarch:r${i}`,
        accountId: "monarch:m1",
        date: dayOf(i),
        amountCents: -cents(i),
        merchant: `Shop ${i}`,
        rawDescription: `SHOP ${i}`,
        categoryId: "food",
      }),
    ),
    makeTransaction({
      id: "monarch:extra",
      accountId: "monarch:m1",
      date: "2030-11-02",
      amountCents: -55_500,
      merchant: "Gone Shop",
      categoryId: null,
    }),
    makeTransaction({
      id: "monarch:old",
      accountId: "monarch:m1",
      date: "2028-01-01",
      amountCents: -800,
      merchant: "Old Shop",
      categoryId: null,
    }),
  ]);
  await ledger.setOverride("monarch:r3", { notes: "kept note" });
  const page = {
    added: [
      ...Array.from({ length: rows }, (_, i) => bankRow(i)),
      { ...bankRow(rows + 1), amount: 66.66, name: "BANK ONLY" },
      { ...bankRow(rows + 2, "acc_sav"), amount: -100 },
    ],
    modified: [],
    removed: [],
    next_cursor: "c1",
    has_more: false,
    transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
  };
  const none = [] as unknown[];
  const empty = { ...page, added: none, modified: none, removed: none, next_cursor: "c1" };
  const listed = structuredClone(accountsResponse.accounts.slice(0, 2));
  const fake = fakePlaid({
    "/accounts/get": () => ({ ...accountsResponse, accounts: listed }),
    "/item/get": { item: { item_id: "item-1", products: ["transactions"] } },
    "/transactions/sync": (body: Record<string, unknown>) => (body.cursor ? empty : page),
  });
  const env = plaidEnv(db);
  const exec = executionCtx();
  const clock = { now: NOW };
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => clock.now });
  const send = async (
    path: string,
    body?: unknown,
    method = body === undefined ? "GET" : "POST",
  ) => {
    const res = await routes.request(
      path,
      body === undefined
        ? { method }
        : { method, body: JSON.stringify(body), headers: { "content-type": "application/json" } },
      env,
      exec.ctx,
    );
    await exec.done();
    return res;
  };
  await send("/exchange", { public_token: "p", institution_name: "Test Bank" });
  const config = await plaidConfig(env, { fetch: fake.fetchFn });
  if (!config) throw new Error("no config");
  const items = plaidItems(db, config.vault);
  const deps = (over: Partial<{ ledger: OverridableLedger }> = {}) => ({
    api: config.api,
    db,
    items,
    now: NOW,
    timeZone: undefined,
    ...over,
  });
  const ledgerFor = d1Ledger(db, () => NOW.toISOString());
  const sync = async (events: Partial<typeof empty> = {}) => {
    Object.assign(empty, { added: [], modified: [], removed: [] }, events);
    await items.requestSync("item-1", clock.now.toISOString());
    const result = await runPlaidSync(env, { fetch: fake.fetchFn, now: () => clock.now });
    if (!result?.ok) throw new Error(result?.error ?? "sync failed");
  };
  return {
    clock,
    db,
    send,
    deps,
    items,
    listed,
    sync,
    ledger: ledgerFor,
    env,
    plaidDeps: { fetch: fake.fetchFn, now: () => NOW },
  };
};

export const PICKS = { matches: { "plaid:acc_chk": "monarch:m1", "plaid:acc_sav": null } };
