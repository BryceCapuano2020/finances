import { demoSnapshot } from "@finances/core";
import { views } from "@finances/views";
import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { call, readContext } from "../../../test/mcp-read.ts";
import { fakePlaid, plaidEnv, plaidLedger, seedItem } from "../../../test/plaid/fake.ts";
import { linkWorld } from "../../../test/plaid/link-world.ts";
import { listAccounts } from "../../mcp/tools/read/accounts.ts";
import { getNetWorth } from "../../mcp/tools/read/networth.ts";
import { runPlaidSync } from "./source.ts";

const account = (type: string, current: number | null, available: number | null = null) => ({
  account_id: "a",
  name: "Account",
  type,
  subtype: type,
  balances: { current, available },
});

const world = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  return async (day: string, answered: object) => {
    const now = () => new Date(`${day}T12:00:00Z`);
    await items.requestSync("item-1", now().toISOString());
    const fake = fakePlaid({
      "/accounts/get": { accounts: [answered] },
      "/item/get": { item: { products: [] } },
    });
    expect(await runPlaidSync(plaidEnv(db), { fetch: fake.fetchFn, now })).toMatchObject({
      ok: true,
    });
    const snapshot = { ...demoSnapshot(), ...(await ledger.snapshot("2030-01-01", "2030-12-31")) };
    const stored = snapshot.accounts.find((a) => a.id === "plaid:a");
    const shown = views.account?.({ snapshot, today: day }, { id: "plaid:a" }) as {
      account: { balance: string };
    };
    return {
      cents: stored?.balanceCents,
      missing: stored?.balanceMissing,
      updated: stored?.updatedAt.slice(0, 10),
      shown: shown.account.balance,
      history: (
        await db.prepare("SELECT date FROM account_balances ORDER BY date").all<{ date: string }>()
      ).results.map((r) => r.date),
    };
  };
};

it.each([
  ["depository", 60_000, 6_000_000],
  ["credit", 1_200, -120_000],
  ["loan", 9_000, -900_000],
  ["investment", 60_000, 6_000_000],
])(
  "keeps the last balance of a %s account the bank gives none for",
  async (type, answer, cents) => {
    const sync = await world();
    await sync("2030-11-01", account(type, answer));
    const gap = await sync("2030-11-02", account(type, null, type === "depository" ? null : 500));
    expect(gap).toMatchObject({ cents, missing: "stale", updated: "2030-11-01" });
    expect(gap.history).toEqual(["2030-11-01"]);
    const back = await sync("2030-11-03", account(type, answer));
    expect(back).toMatchObject({
      cents,
      updated: "2030-11-03",
      history: ["2030-11-01", "2030-11-03"],
    });
    expect(back.missing).toBeUndefined();
  },
);

it.each(["depository", "credit", "investment"])(
  "shows a %s account that never had a balance as unknown, with no history",
  async (type) => {
    const sync = await world();
    const first = await sync("2030-11-01", account(type, null));
    expect(first).toMatchObject({ cents: 0, missing: "never", shown: "-", history: [] });
    expect((await sync("2030-11-02", account(type, null))).missing).toBe("never");
    expect((await sync("2030-11-03", account(type, 25))).missing).toBeUndefined();
  },
);

it("reads what a checking account can spend when it gives no current balance", async () => {
  const sync = await world();
  expect(await sync("2030-11-01", account("depository", null, 40))).toMatchObject({ cents: 4_000 });
});

it("dates an unchanged balance by the last day the bank gave it", async () => {
  const sync = await world();
  await sync("2030-11-01", account("depository", 50));
  await sync("2030-11-02", account("depository", 50));
  expect((await sync("2030-11-05", account("depository", null))).updated).toBe("2030-11-02");
});

it("tells an assistant of an unknown balance with null, as the app shows it", async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  const now = () => new Date("2030-11-01T12:00:00Z");
  await items.requestSync("item-1", now().toISOString());
  const fake = fakePlaid({
    "/accounts/get": { accounts: [account("credit", null)] },
    "/item/get": { item: { products: [] } },
  });
  await runPlaidSync(plaidEnv(db), { fetch: fake.fetchFn, now });
  const ctx = () => readContext({}, { ledger, today: "2030-11-01", now: now().toISOString() });
  expect((await call(listAccounts, {}, ctx())).data).toMatchObject({
    rows: [{ id: "plaid:a", balance_cents: null }],
  });
  expect((await call(getNetWorth, { response_format: "detailed" }, ctx())).data).toMatchObject({
    groups: [
      { group: "credit", total_cents: null, accounts: [{ id: "plaid:a", balance_cents: null }] },
    ],
  });
});

it("compares no balance in the link preview when the bank gave none", async () => {
  const world = await linkWorld(3);
  world.listed.splice(1);
  Object.assign(world.listed[0]?.balances ?? {}, { current: null, available: null });
  const preview = await (await world.send("/items/item-1/preview")).json();
  expect(preview).toMatchObject({
    accounts: [{ plaidAccount: "plaid:acc_chk", monarchAccount: "monarch:m1", tieOut: null }],
  });
});
