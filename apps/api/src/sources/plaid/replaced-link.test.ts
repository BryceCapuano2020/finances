import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "../../../test/plaid/fake.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { plaidRoutes } from "./routes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");
const LUMP = "monarch:lump";

const account = (id: string, current: number | null) => ({
  account_id: id,
  name: id,
  official_name: null,
  type: "investment",
  subtype: "ira",
  mask: null,
  balances: { current, available: null, limit: null, iso_currency_code: "USD" },
});

const setup = async (roth: number | null = 6000) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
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
      accounts: [account("roth", roth), account("brokerage", 3000)],
    },
    "/investments/holdings/get": { holdings: [], securities: [] },
    "/investments/transactions/get": {
      investment_transactions: [],
      total_investment_transactions: 0,
    },
  });
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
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
  return { db, ledger, send, lump, confirm, fake };
};

const NEW = { "plaid:roth": null, "plaid:brokerage": null };
const BOTH = { "plaid:roth": LUMP, "plaid:brokerage": LUMP };

describe("replacing an imported account in the matching step", () => {
  it("offers it and waits for the person", async () => {
    const w = await setup();
    const preview = (await (await w.send("/items/item-1/preview")).json()) as {
      status: string;
      wholes: object[];
    };
    expect(preview.status).toBe("preview");
    expect(preview.wholes).toEqual([{ id: LUMP, name: "Old lump" }]);
  });

  it("shrinks it by the parts and keeps it open until told that was all", async () => {
    const w = await setup();
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(202);
    expect(await w.lump()).toMatchObject({ balanceCents: 100_000 });
    expect((await w.lump())?.closedOn).toBeUndefined();
  });

  it("closes it when that was all", async () => {
    const w = await setup();
    await w.confirm({ matches: NEW, parts: BOTH, finished: [LUMP] });
    expect((await w.lump())?.closedOn).toBe("2030-11-10");
  });

  it.each([
    ["an account that is matched too", { matches: { ...NEW, "plaid:roth": LUMP }, parts: BOTH }],
    ["an unknown account", { matches: NEW, parts: { "plaid:roth": "monarch:none" } }],
    ["a close with no part", { matches: NEW, finished: [LUMP] }],
  ])("refuses %s", async (_, body) => {
    const w = await setup();
    expect((await w.confirm(body)).status).toBe(409);
  });

  it("waits for a balance before an account can be part of it", async () => {
    const w = await setup(null);
    const preview = (await (await w.send("/items/item-1/preview")).json()) as {
      accounts: { balanceMissing?: boolean }[];
    };
    expect(preview.accounts.map((a) => Boolean(a.balanceMissing))).toEqual([true, false]);
    expect((await w.confirm({ matches: NEW, parts: BOTH })).status).toBe(409);
    expect((await w.confirm({ matches: NEW })).status).toBe(202);
    expect(await w.lump()).toMatchObject({ balanceCents: 1_000_000 });
  });
});

describe("undoing a link whose accounts were marked as parts later", () => {
  const linked = async () => {
    const w = await setup();
    await w.confirm({ matches: NEW });
    const mark = (part: string, closes = false) =>
      w.ledger.replaceAccount({ account: LUMP, parts: [part], closes, on: "2030-11-10" });
    await mark("plaid:roth");
    await mark("plaid:brokerage", true);
    const undo = () => w.send("/runs/link:item-1/undo", {});
    return { ...w, undo };
  };

  it("takes the parts back and leaves the imported account whole", async () => {
    const w = await linked();
    expect(await w.lump()).toMatchObject({ balanceCents: 100_000, closedOn: "2030-11-10" });
    expect((await w.undo()).status).toBe(200);
    expect(await w.lump()).toMatchObject({ balanceCents: 1_000_000 });
    expect((await w.lump())?.closedOn).toBeUndefined();
    expect((await w.ledger.accounts()).map((a) => a.id)).toEqual([LUMP]);
  });

  it("is still held back by an edit a person made", async () => {
    const w = await linked();
    await w.ledger.updateAccount("plaid:roth", { userName: "Mine" });
    expect((await w.undo()).status).toBe(409);
  });
});
