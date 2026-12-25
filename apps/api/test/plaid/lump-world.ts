import { d1Ledger } from "../../src/db/ledger.ts";
import { plaidRoutes } from "../../src/sources/plaid/routes.ts";
import { makeAccount } from "../builders.ts";
import { testD1 } from "../d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "./fake.ts";

export const NOW = new Date("2030-11-10T12:00:00Z");
export const LUMP = "monarch:lump";

export const account = (id: string, current: number | null) => ({
  account_id: id,
  name: id,
  official_name: null,
  type: "investment",
  subtype: "ira",
  mask: null,
  balances: { current, available: null, limit: null, iso_currency_code: "USD" },
});

export const lumpWorld = async (roth: number | null = 6000, whole = true) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  const listed = [account("roth", roth), account("brokerage", 3000)];
  if (whole)
    await ledger.upsertAccounts([
      makeAccount({
        id: LUMP,
        externalId: "lump",
        name: "Old lump",
        institution: "Imported",
        type: "investment",
        balanceCents: 1_000_000,
      }),
    ]);
  const fake = fakePlaid({
    "/item/get": { item: { item_id: "item-1", products: ["investments"] } },
    "/accounts/get": {
      item: { item_id: "item-1", error: null },
      accounts: listed,
    },
    "/investments/holdings/get": { holdings: [], securities: [] },
    "/investments/transactions/get": {
      investment_transactions: [],
      total_investment_transactions: 0,
    },
  });
  const deps = { fetch: fake.fetchFn, now: () => NOW };
  const routes = plaidRoutes(deps);
  const env = plaidEnv(db);
  const send = async (path: string, body?: unknown) => {
    const exec = executionCtx();
    const init = body
      ? {
          method: "POST",
          body: JSON.stringify(body),
          headers: { "content-type": "application/json" },
        }
      : {};
    const res = await routes.request(path, init, env, exec.ctx);
    await exec.done();
    return res;
  };
  await send("/exchange", { public_token: "p", institution_name: "Test Bank" });
  const lump = async () => (await ledger.accounts()).find((a) => a.id === LUMP);
  const confirm = (body: object) => send("/items/item-1/confirm", body);
  return { db, ledger, send, lump, confirm, fake, env, deps, listed };
};

export const NEW = { "plaid:roth": null, "plaid:brokerage": null };
export const BOTH = { "plaid:roth": LUMP, "plaid:brokerage": LUMP };
