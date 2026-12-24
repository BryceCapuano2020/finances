import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { call, readContext } from "../../test/mcp-read.ts";
import type { AgentLedger } from "../mcp/contract.ts";
import { getRecurring } from "../mcp/tools/read/recurring.ts";
import { d1Ledger } from "./ledger.ts";

const MONTHLY = { every: "month", interval: 1, day: 2 };

const setup = async (cadence: object = MONTHLY, dates = ["2030-05-31", "2030-06-10"]) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => "2030-06-20T12:00:00Z");
  await ledger.upsertAccounts([makeAccount({ id: "a1", externalId: "a1", source: "manual" })]);
  const row = (id: string, date: string) =>
    makeTransaction({
      id,
      accountId: "a1",
      date,
      amountCents: -5_000,
      merchant: "Northwind",
      categoryId: null,
    });
  await ledger.upsertTransactions(dates.map((date) => row(date, date)));
  await db
    .prepare(
      `INSERT INTO schedule_entries (id, kind, name, payees_json, amount_cents, amount_varies,
        cadence_json, anchor, state, updated_at)
       VALUES ('gym', 'bill', 'Northwind', '["Northwind"]', -5000, 0,
        ?, '2030-06-02', 'confirmed', '2030-01-01')`,
    )
    .bind(JSON.stringify(cadence))
    .run();
  return ledger;
};

describe("a loaded snapshot", () => {
  it("carries the older payment of a bill", async () => {
    const ledger = await setup();
    const snapshot = await ledger.snapshot("2030-06-01", "2030-06-20");
    expect(snapshot.older?.claimable?.map((t) => t.id)).toEqual(["2030-05-31"]);
    expect(snapshot.schedule?.map((e) => e.id)).toEqual(["gym"]);
  });

  it("tells an assistant when the bill was last paid and is next due", async () => {
    const ledger = (await setup({ every: "month", interval: 12, day: 2 }, [
      "2030-05-31",
    ])) as unknown as AgentLedger;
    const ctx = readContext({}, { ledger, today: "2031-06-20" });
    const { data } = await call(getRecurring, { response_format: "detailed" }, ctx);
    expect(data.rows).toMatchObject([{ next_date: "2031-06-02", last_date: "2030-05-31" }]);
  });
});
