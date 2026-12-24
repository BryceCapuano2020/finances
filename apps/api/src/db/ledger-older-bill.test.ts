import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { carryFixture, monthly, RECENT } from "../../test/carry.ts";
import { testD1 } from "../../test/d1.ts";
import { call, readContext } from "../../test/mcp-read.ts";
import type { AgentLedger } from "../mcp/contract.ts";
import { getRecurring } from "../mcp/tools/read/recurring.ts";
import { d1Ledger } from "./ledger.ts";
import { scheduledSnapshot } from "./scheduled-snapshot.ts";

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
    const snapshot = await scheduledSnapshot(ledger, "2030-06-01", "2030-06-20");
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

describe("the older payments on the read that first lists a bill", () => {
  const FROM = "2030-02-01";
  const older = async (f: Awaited<ReturnType<typeof carryFixture>>) => {
    const snapshot = await scheduledSnapshot(f.ledger, FROM, f.clock.at.slice(0, 10));
    const claimable = snapshot.older?.claimable?.map((t) => t.merchant) ?? [];
    return { bills: snapshot.schedule?.map((e) => e.name), payers: [...new Set(claimable)].sort() };
  };

  it("come with a list that was still empty", async () => {
    const f = await carryFixture();
    const rows = monthly("Streamly", "20", RECENT, -1_500);
    await f.ledger.upsertTransactions(rows.map((t) => ({ ...t, categoryId: null })));
    expect(await older(f)).toEqual({ bills: ["Streamly"], payers: ["Streamly"] });
  });

  it("come with a bill whose decision is carried over on that read", async () => {
    const f = await carryFixture();
    await f.ledger.upsertTransactions([
      ...monthly("City Power", "05", RECENT, -9_000),
      ...monthly("Streamly", "20", RECENT, -1_500),
    ]);
    await f.decide("city power|c1", "confirmed", "2030-01-20T00:00:00.000Z");
    await f.ledger.scheduleEntries();
    await f.decide("streamly|c1", "confirmed", "2030-02-20T00:00:00.000Z");
    expect(await older(f)).toEqual({
      bills: ["City Power", "Streamly"],
      payers: ["City Power", "Streamly"],
    });
  });
});
