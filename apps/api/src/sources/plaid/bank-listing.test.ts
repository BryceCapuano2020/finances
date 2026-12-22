import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import {
  fakePlaid,
  plaidEnv,
  plaidError,
  plaidLedger,
  seedItem,
} from "../../../test/plaid/fake.ts";
import { accountsResponse } from "../../../test/plaid/fixtures.ts";
import { ledgerEditRoutes } from "../../routes/ledger-edit.ts";
import { plaidSource } from "./source.ts";

const [first, ...rest] = accountsResponse.accounts;
const ID = `plaid:${first?.account_id}`;

const world = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  const sync = async (
    day: string,
    accounts = accountsResponse.accounts,
    broken = {},
    error: object | null = null,
  ) => {
    const now = new Date(`2030-11-${day}T12:00:00Z`);
    await items.requestSync("item-1", now.toISOString());
    const item = { ...accountsResponse.item, error };
    const answer = { ...accountsResponse, item, accounts };
    const fake = fakePlaid({ "/accounts/get": answer, ...broken });
    const result = await plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now: () => now }).sync(
      ledger,
      "2030-10-01",
    );
    expect(result.ok).toBe(Object.keys(broken).length === 0);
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

it("dates the mark from the last answer that listed it, not the last whole sync", async () => {
  const { db, sync, account } = await world();
  await sync("01");
  await sync("20", accountsResponse.accounts, {
    "/transactions/sync": plaidError("INTERNAL_SERVER_ERROR", 500),
  });
  await sync("25", rest);
  expect((await account())?.bankLastReportedOn).toBe("2030-11-20");

  // Undoing what set the mark loses no knowledge of when the bank last listed it.
  await db.prepare("UPDATE accounts SET bank_last_reported_on = NULL").run();
  await sync("27", rest);
  expect((await account())?.bankLastReportedOn).toBe("2030-11-20");
});

it("takes the last change the bank made when no listing day is stored", async () => {
  const { db, sync, account } = await world();
  await sync("01");
  await db.prepare("DELETE FROM plaid_account_listings").run();
  await sync("25", rest);
  expect((await account())?.bankLastReportedOn).toBe("2030-11-01");
});

it("keeps an owner's close a drop when the bank is removed later", async () => {
  const { db, ledger, sync } = await world();
  await sync("01");
  await sync("05", rest);
  await ledger.closeAccount(ID, "2030-11-06");
  const others = rest.map((a) => `plaid:${a.account_id}`);
  await ledger.closeAccounts([ID, ...others], "2030-11-20");
  await db.prepare("DELETE FROM plaid_item_accounts").run();
  const { accounts } = await ledger.snapshot("2030-10-01", "2030-11-30");
  const byId = new Map(accounts.map((a) => [a.id, a]));
  expect(byId.get(ID)).toMatchObject({ closedOn: "2030-11-06" });
  expect(byId.get(ID)?.disconnected).toBeUndefined();
  expect(byId.get(others[0] as string)).toMatchObject({
    closedOn: "2030-11-20",
    disconnected: true,
  });
});

it("leaves out a marked account nobody closed when the bank is removed", async () => {
  const { db, ledger, sync } = await world();
  await sync("01");
  await sync("05", rest);
  await ledger.closeAccounts([ID], "2030-11-20");
  await db.prepare("DELETE FROM plaid_item_accounts").run();
  const { accounts } = await ledger.snapshot("2030-10-01", "2030-11-30");
  const account = accounts.find((a) => a.id === ID);
  expect(account).toMatchObject({ closedOn: "2030-11-20", disconnected: true });
  expect(account?.bankLastReportedOn).toBeUndefined();
});

it("marks nothing when the bank answers with no accounts at all", async () => {
  const { ledger, sync } = await world();
  await sync("01");
  const before = await ledger.accounts();
  await sync("05", []);
  expect(await ledger.accounts()).toEqual(before);
});

const marked = async (ledger: Awaited<ReturnType<typeof world>>["ledger"]) =>
  (await ledger.accounts()).filter((a) => a.bankLastReportedOn).map((a) => a.id);

it("marks nothing on an empty answer, and keeps the marks it had", async () => {
  const { ledger, sync } = await world();
  await sync("01");
  await sync("05", []);
  expect(await marked(ledger)).toEqual([]);
  await sync("08", rest);
  await sync("09", []);
  expect(await marked(ledger)).toEqual([ID]);
});

it("marks nothing on an answer the bank flags with an error", async () => {
  const { ledger, sync } = await world();
  await sync("01");
  await sync("05", rest, {}, { error_code: "INSTITUTION_DOWN" });
  expect(await marked(ledger)).toEqual([]);
});
