import { describe, expect, it } from "vitest";
import { POWER, scheduleFixture } from "../test/schedule.ts";
import { d1Ledger } from "./db/ledger.ts";
import { runSync } from "./sync.ts";

const scheduleBatches = async (f: Awaited<ReturnType<typeof scheduleFixture>>) =>
  (await f.batches()).filter((b) => b.rows.some((r) => r.entityId.startsWith("schedule:")));

describe("sync suggestions", () => {
  it("adds a suggestion once, however often it runs", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    await f.suggest();
    expect(await f.stored()).toMatchObject([
      { id: "suggested:subscription:streamly", state: "suggested", amountCents: -1_500 },
    ]);
    const batches = await scheduleBatches(f);
    expect(batches.map((b) => b.actor)).toEqual([{ kind: "sync", source: "schedule" }]);
  });

  it("is logged as sync and cannot be undone", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [batch] = await scheduleBatches(f);
    expect((await f.send("POST", `/changes/${batch?.id}/undo`)).status).toBe(400);
    expect(await f.stored()).toHaveLength(1);
  });

  it("is logged as sync when an assistant's call ran it", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    await f.db.batch([f.db.prepare("DELETE FROM schedule_entries")]);
    const agent = d1Ledger(
      f.db,
      () => "2030-02-01T13:00:00Z",
      undefined,
      { kind: "agent", connectionId: "conn-1", clientId: "c", name: "Agent" },
      { tool: "sync_now", summary: "Synced" },
    );
    await runSync(agent, [], "2030-02-01");
    const [batch] = await scheduleBatches(f);
    expect(batch?.actor).toEqual({ kind: "sync", source: "schedule" });
  });

  it.each(["confirm", "dismiss"])("never touches what the owner chose to %s", async (decision) => {
    const f = await scheduleFixture();
    await f.suggest();
    await f.send("POST", "/schedule/decide", {
      decisions: [{ id: "suggested:subscription:streamly", decision }],
    });
    const before = await f.stored();
    await f.suggest();
    expect(await f.stored()).toEqual(before);
  });

  it("leaves a row the owner confirmed while sync was working", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [found] = await f.stored();
    if (!found) throw new Error("no suggestion");
    await f.send("PATCH", `/schedule/${encodeURIComponent(found.id)}`, { name: "Mine" });
    const seen = await f.ledger.scheduleEntries();
    await f.ledger.refreshSchedule(
      { save: [{ ...found, name: "Sync" }], remove: [found.id] },
      seen,
    );
    expect(await f.stored()).toMatchObject([{ name: "Mine", state: "confirmed" }]);
  });

  it("removes a suggestion its charges no longer support, and keeps added entries", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    await f.add(POWER);
    await f.db.batch([f.db.prepare("DELETE FROM transactions WHERE merchant = 'Streamly'")]);
    await runSync(f.ledger, [], "2030-02-01");
    expect((await f.stored()).map((e) => e.name)).toEqual(["City Power"]);
  });
});
