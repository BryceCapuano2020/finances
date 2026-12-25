import { demoSnapshot } from "@finances/core";
import { views } from "@finances/views";
import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { call, readContext } from "../../../test/mcp-read.ts";
import {
  fakePlaid,
  plaidEnv,
  plaidError,
  plaidLedger,
  seedItem,
} from "../../../test/plaid/fake.ts";
import { getHoldings } from "../../mcp/tools/read/holdings.ts";
import { plaidSource } from "./source.ts";

const account = (balance: number) => ({
  account_id: "brk",
  name: "Roth IRA",
  type: "investment",
  subtype: "roth",
  balances: { current: balance },
});
const good = {
  holdings: [{ account_id: "brk", security_id: "s", quantity: 10, institution_value: 10_000 }],
  securities: [{ security_id: "s", ticker_symbol: "VTI" }],
};

const world = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const { ledger } = plaidLedger(db);
  const sync = async (day: string, balance: number, holdings: unknown) => {
    const now = () => new Date(`${day}T12:00:00Z`);
    await items.requestSync("item-1", now().toISOString());
    const fake = fakePlaid({
      "/accounts/get": { accounts: [account(balance)] },
      "/item/get": { item: { products: ["investments"] } },
      "/investments/holdings/get": holdings,
    });
    await plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now }).sync(ledger, "");
    const now_ = now().toISOString();
    const { data } = await call(
      getHoldings,
      {},
      readContext({}, { ledger, today: day, now: now_ }),
    );
    const snapshot = { ...demoSnapshot(), ...(await ledger.snapshot("2030-01-01", "2030-12-31")) };
    const shown = views.account?.({ snapshot, today: day }, { id: "plaid:brk" }) as {
      account: { holdings: { symbol: string }[]; holdingsNote: string | null };
    };
    return { told: (data.accounts as object[])[0], ...shown.account };
  };
  return { db, sync };
};

it("dates old holdings and works no cash out from a newer balance", async () => {
  const { sync } = await world();
  await sync("2030-11-01", 10_000, good);
  const after = await sync("2030-11-10", 10_800, plaidError("INTERNAL_SERVER_ERROR", 500));
  expect(after.told).toMatchObject({ holdings_as_of: "2030-11-01", cash_cents: null });
  expect(after.holdings.map((h) => h.symbol)).toEqual(["VTI"]);
  expect(after.holdingsNote).toBe("As of Nov 1");
  const again = await sync("2030-11-11", 10_800, good);
  expect(again.told).toMatchObject({ holdings_as_of: "2030-11-11", cash_cents: 80_000 });
  expect(again.holdingsNote).toBeNull();
});

it("shows holdings the bank has not readied as loading, with no cash", async () => {
  const { sync } = await world();
  const first = await sync("2030-11-01", 6_400, plaidError("PRODUCT_NOT_READY"));
  expect(first.told).toMatchObject({ holdings_as_of: null, cash_cents: null });
  expect(first.holdingsNote).toBe("Loading");
  expect((await sync("2030-11-02", 10_000, good)).holdingsNote).toBeNull();
});

it("keeps the day of old holdings when the bank later answers not ready", async () => {
  const { sync } = await world();
  await sync("2030-11-01", 10_000, good);
  const after = await sync("2030-11-10", 10_800, plaidError("PRODUCT_NOT_READY"));
  expect(after.holdingsNote).toBe("As of Nov 1");
});

it("works no cash out when the sync stops right after the new balance", async () => {
  const { db, sync } = await world();
  await sync("2030-11-01", 10_000, good);
  await db.exec(
    "CREATE TRIGGER stop BEFORE INSERT ON plaid_item_accounts BEGIN SELECT RAISE(ABORT, 'stop'); END",
  );
  const after = await sync("2030-11-10", 10_800, good);
  expect(after.told).toMatchObject({ cash_cents: null });
});

it("says nothing of cash or a day when the very first holdings read fails", async () => {
  const { sync } = await world();
  const first = await sync("2030-11-01", 5_300, plaidError("INTERNAL_SERVER_ERROR", 500));
  expect(first.told).toMatchObject({ holdings_as_of: null, cash_cents: null });
});

it("says the same when the first sync stops before it asks for holdings", async () => {
  const { db, sync } = await world();
  await db.exec(
    "CREATE TRIGGER stop BEFORE UPDATE OF products ON plaid_items BEGIN SELECT RAISE(ABORT, 'stop'); END",
  );
  const first = await sync("2030-11-01", 5_300, good);
  expect(first.told).toMatchObject({ holdings_as_of: null, cash_cents: null });
});
