import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "../../../test/plaid/fake.ts";
import { plaidRoutes } from "./routes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

// One bank with one checking account and one $100 charge. Every connection gets new ids.
const bank = (connection: { n: number }) => ({
  "/item/public_token/exchange": () => ({
    access_token: `access-${connection.n}`,
    item_id: `item-${connection.n}`,
  }),
  "/item/get": () => ({
    item: { item_id: `item-${connection.n}`, products: ["transactions"] },
  }),
  "/accounts/get": () => ({
    accounts: [
      {
        account_id: `chk-${connection.n}`,
        name: "Everyday",
        mask: "1111",
        type: "depository",
        subtype: "checking",
        balances: { current: 5000, available: 5000 },
      },
    ],
  }),
  "/transactions/sync": () => ({
    added: [
      {
        transaction_id: `charge-${connection.n}`,
        account_id: `chk-${connection.n}`,
        date: "2030-11-02",
        amount: 100,
        name: "Corner Grocer",
        iso_currency_code: "USD",
        pending: false,
      },
    ],
    modified: [],
    removed: [],
    next_cursor: "c1",
    has_more: false,
    transactions_update_status: "HISTORICAL_UPDATE_COMPLETE",
  }),
});

const setup = () => {
  const db = testD1();
  const connection = { n: 1 };
  const fake = fakePlaid(bank(connection));
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
  const env = plaidEnv(db);
  const send = async (path: string, method = "GET", body?: unknown) => {
    const exec = executionCtx();
    const res = await routes.request(
      path,
      {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
        headers: { "content-type": "application/json" },
      },
      env,
      exec.ctx,
    );
    await exec.done();
    return res;
  };
  const connect = async () => {
    await send("/exchange", "POST", { public_token: "p", institution_name: "Test Bank" });
    await send("/items");
    await send("/items");
  };
  const reconnectAfterRemoving = async () => {
    await connect();
    await send("/items/item-1", "DELETE");
    connection.n = 2;
    await connect();
  };
  return { db, send, reconnectAfterRemoving };
};

const rows = async (db: D1Database) =>
  (await db.prepare("SELECT id, account_id FROM transactions ORDER BY id").all()).results;

describe("connecting a removed bank again", () => {
  it("waits for review and offers the removed account", async () => {
    const { send, reconnectAfterRemoving } = setup();
    await reconnectAfterRemoving();
    const preview = (await (await send("/items/item-2/preview")).json()) as {
      accounts: { match: unknown }[];
    };
    expect(preview.accounts.map((a) => a.match)).toEqual([
      { kind: "sure", plaid: "plaid:chk-2", monarch: "plaid:chk-1" },
    ]);
  });

  it("keeps one copy of the history once confirmed", async () => {
    const { db, send, reconnectAfterRemoving } = setup();
    await reconnectAfterRemoving();
    const res = await send("/items/item-2/confirm", "POST", {
      matches: { "plaid:chk-2": "plaid:chk-1" },
    });
    expect(res.status).toBe(202);
    expect(await rows(db)).toEqual([{ id: "plaid:charge-2", account_id: "plaid:chk-2" }]);
  });
});
