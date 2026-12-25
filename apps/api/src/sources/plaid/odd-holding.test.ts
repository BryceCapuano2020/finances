import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { call, readContext } from "../../../test/mcp-read.ts";
import { fakePlaid, plaidEnv, plaidLedger, seedItem } from "../../../test/plaid/fake.ts";
import { exportPages } from "../../data/read.ts";
import { getHoldings } from "../../mcp/tools/read/holdings.ts";
import { getInvestments } from "../../mcp/tools/read/investments.ts";
import { plaidSource } from "./source.ts";

it("syncs a bank with a holding that lacks its quantity or value, and keeps both unknown", async () => {
  const db = testD1();
  await seedItem(db);
  const { ledger } = plaidLedger(db);
  const lot = { account_id: "acc_brk", cost_basis: null };
  const fake = fakePlaid({
    "/investments/holdings/get": {
      holdings: [
        { ...lot, security_id: "a", quantity: null, institution_value: 100 },
        { ...lot, security_id: "b", quantity: 2, institution_value: null },
      ],
      securities: [
        { security_id: "a", ticker_symbol: "AAA" },
        { security_id: "b", ticker_symbol: "BBB" },
      ],
    },
  });
  const now = () => new Date("2030-11-10T12:00:00Z");
  const result = await plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now }).sync(ledger, "");
  expect(result).toMatchObject({ ok: true });
  const { holdings } = await ledger.snapshot("2030-01-01", "2030-12-31");
  expect(holdings.map((h) => [h.symbol, h.quantity, h.valueCents])).toEqual([
    ["AAA", null, 10_000],
    ["BBB", 2, null],
  ]);

  const table = (await exportPages(db)).find((x) => x.name === "holdings");
  const exported = [];
  for await (const page of table?.pages ?? []) exported.push(...page);
  expect(exported).toMatchObject([
    { symbol: "AAA", quantity: null, value_cents: 10_000 },
    { symbol: "BBB", quantity: 2, value_cents: null },
  ]);

  const ctx = () => readContext({}, { ledger, today: "2030-11-10", now: now().toISOString() });
  const told = (await call(getHoldings, {}, ctx())).data;
  expect(told.accounts).toMatchObject([{ cash_cents: null }]);
  expect(told.holdings).toMatchObject([
    { symbol: "AAA", quantity: null, value_cents: 10_000 },
    { symbol: "BBB", quantity: 2, value_cents: null, share_of_account_pct: null },
  ]);
  expect((await call(getInvestments, {}, ctx())).data.holdings).toEqual([]);
});

it("keeps the bank's id of an unnamed holding in the export, to tell two apart", async () => {
  const db = testD1();
  await seedItem(db);
  const { ledger } = plaidLedger(db);
  const lot = { account_id: "acc_brk", quantity: 1, cost_basis: null };
  const fake = fakePlaid({
    "/investments/holdings/get": {
      holdings: [
        { ...lot, security_id: "sec-one", institution_value: 100 },
        { ...lot, security_id: "sec-two", institution_value: 50 },
        { ...lot, security_id: "sec-named", institution_value: 10 },
      ],
      securities: [{ security_id: "sec-named", ticker_symbol: "AAA" }],
    },
  });
  const now = () => new Date("2030-11-10T12:00:00Z");
  await plaidSource(plaidEnv(db), { fetch: fake.fetchFn, now }).sync(ledger, "");

  const table = (await exportPages(db)).find((x) => x.name === "holdings");
  const exported: Record<string, unknown>[] = [];
  for await (const page of table?.pages ?? []) exported.push(...page);
  expect(exported.map((r) => [r.symbol, r.security_id]).sort()).toEqual([
    ["AAA", null],
    ["Unnamed holding 2", "sec-two"],
    ["Unnamed holding", "sec-one"],
  ]);
});
