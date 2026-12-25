import { describe, expect, it, vi } from "vitest";
import { makeTransaction } from "../../test/builders.ts";
import { carryFixture, monthly, RECENT } from "../../test/carry.ts";
import { POWER } from "../../test/schedule.ts";
import { scheduleWrites } from "./write/schedule-refresh.ts";

const ID = "suggested:subscription:streamly";
const charges = () =>
  monthly("Streamly", "20", RECENT, -1_500).map((t) => ({ ...t, categoryId: null }));

/** Three monthly charges, an empty list and no sync yet. */
const unsynced = async () => {
  const f = await carryFixture();
  await f.ledger.upsertTransactions(charges());
  const listed = async () => (await f.send("GET", "/schedule")).body.entries;
  const ids = async () => (await f.rows()).map((r) => r.id);
  const batches = async () =>
    (await f.db.prepare("SELECT actor_json FROM change_batches").all<{ actor_json: string }>())
      .results;
  return { ...f, listed, ids, batches };
};

describe("first read of an empty schedule", () => {
  it("shows the bills without a sync, and a later sync adds nothing twice", async () => {
    const f = await unsynced();
    expect(await f.listed()).toMatchObject([{ id: ID, state: "suggested", amountCents: -1_500 }]);
    await f.sync();
    expect(await f.ids()).toEqual([ID]);
  });

  it("writes nothing while everything is being deleted", async () => {
    const f = await unsynced();
    await f.db.exec("INSERT INTO plaid_locks VALUES ('erase', '9999-01-01')");
    expect(await f.ledger.scheduleEntries()).toEqual([]);
    expect(await f.ids()).toEqual([]);
    expect(await f.batches()).toEqual([]);
    expect(await f.db.prepare("SELECT 1 FROM schedule_carry").first()).toBeNull();
  });

  it("is logged as sync", async () => {
    const f = await unsynced();
    await f.listed();
    expect((await f.batches()).map((b) => JSON.parse(b.actor_json))).toEqual([
      { kind: "sync", source: "schedule" },
    ]);
  });

  it("adds them once when two reads meet", async () => {
    const f = await unsynced();
    const [one, two] = await Promise.all([f.listed(), f.listed()]);
    expect(one).toEqual(two);
    expect(await f.ids()).toEqual([ID]);
    expect(await f.batches()).toHaveLength(1);
  });

  it("adds them once when a read and a sync meet", async () => {
    const f = await unsynced();
    await Promise.all([f.listed(), f.sync()]);
    expect(await f.ids()).toEqual([ID]);
  });

  it("keeps a dismissed one dismissed", async () => {
    const f = await unsynced();
    await f.listed();
    await f.send("POST", "/schedule/decide", { decisions: [{ id: ID, decision: "dismiss" }] });
    expect(await f.listed()).toMatchObject([{ id: ID, state: "dismissed" }]);
  });

  it("leaves a list the owner emptied empty", async () => {
    const f = await unsynced();
    await f.listed();
    await f.send("DELETE", `/schedule/${encodeURIComponent(ID)}`);
    expect(await f.listed()).toEqual([]);
  });

  it("counts an entry added and deleted by hand as emptied, before any suggestion", async () => {
    const f = await carryFixture();
    const added = await f.send("POST", "/schedule", { entries: [POWER] });
    await f.send("DELETE", `/schedule/${added.body.ids[0]}`);
    await f.ledger.upsertTransactions(charges());
    expect(await f.ledger.scheduleEntries()).toEqual([]);
  });

  it("writes nothing over a change made while it was working", async () => {
    const f = await unsynced();
    const [found] = await f.ledger.scheduleEntries();
    if (!found) throw new Error("nothing suggested");
    await f.send("DELETE", `/schedule/${encodeURIComponent(ID)}`);
    await scheduleWrites(f.db, () => f.clock.at).seedSchedule([found]);
    expect(await f.ids()).toEqual([]);
  });

  it("does not suggest what the old switch turned down", async () => {
    const f = await unsynced();
    await f.stream({ id: "monarch:s", merchant: "Streamly", amountCents: -1_500 });
    await f.decide("monarch:s", "rejected", "2030-01-20T00:00:00.000Z");
    await f.listed();
    expect((await f.rows()).map((r) => r.state)).toEqual(["dismissed"]);
  });

  it("waits while the old decisions cannot be carried", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = await unsynced();
    await f.db.exec("DROP TABLE recurring_streams");
    expect(await f.ledger.scheduleEntries()).toEqual([]);
    vi.restoreAllMocks();
  });

  it("looks again once there are charges to read", async () => {
    const f = await carryFixture();
    expect(await f.ledger.scheduleEntries()).toEqual([]);
    await f.ledger.upsertTransactions([
      makeTransaction({ id: "one", date: "2030-01-20", amountCents: -100 }),
      ...charges(),
    ]);
    expect((await f.ledger.scheduleEntries()).map((e) => e.id)).toEqual([ID]);
  });
});
