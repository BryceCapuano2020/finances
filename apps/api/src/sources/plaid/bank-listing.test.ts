import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidEnv, plaidLedger, seedItem } from "../../../test/plaid/fake.ts";
import { accountsResponse } from "../../../test/plaid/fixtures.ts";
import { ledgerEditRoutes } from "../../routes/ledger-edit.ts";
import { plaidSource } from "./source.ts";

const [first, ...rest] = accountsResponse.accounts;
const ID = `plaid:${first?.account_id}`;

const world = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  const sync = async (day: string, accounts = accountsResponse.accounts) => {
    const now = new Date(`2030-11-${day}T12:00:00Z`);
    await items.requestSync("item-1", now.toISOString());
    const fake = fakePlaid({ "/accounts/get": { ...accountsResponse, accounts } });
    const result = await plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => now }).sync(
      ledger,
      "2030-10-01",
    );
    expect(result.ok).toBe(true);
  };
  const account = async () => (await ledger.accounts()).find((a) => a.id === ID);
  return { db, ledger, sync, account };
};

it("marks a missing account with the last day it was listed, and clears the mark", async () => {
  const { sync, account } = await world();
  await sync("01");
  const before = await account();
  await sync("05", rest);
  await sync("08", rest);
  expect(await account()).toEqual({ ...before, bankLastReportedOn: "2030-11-01" });
  await sync("09");
  expect((await account())?.bankLastReportedOn).toBeUndefined();
});

it("closes a marked account on request, and undo reopens it", async () => {
  const { ledger, sync, account } = await world();
  await sync("01");
  const app = ledgerEditRoutes(() => ledger);
  const close = () =>
    app.request(`/accounts/${ID}`, { method: "PATCH", body: JSON.stringify({ closed: true }) });
  expect((await close()).status).toBe(409);
  await sync("05", rest);
  expect((await account())?.closedOn).toBeUndefined();
  const res = await close();
  expect(res.status).toBe(200);
  const { changeId } = (await res.json()) as { changeId: string };
  expect((await account())?.closedOn).toBeDefined();
  await ledger.undoChange(changeId, false);
  expect((await account())?.closedOn).toBeUndefined();
});
