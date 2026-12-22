import { describe, expect, it, vi } from "vitest";
import { carryFixture, monthly, RECENT } from "../../test/carry.ts";

const OLD = "2030-01-20T00:00:00.000Z";

const household = async () => {
  const f = await carryFixture();
  await f.ledger.upsertTransactions([
    ...monthly("City Power", "05", RECENT, -9_000),
    ...monthly("Streamly", "20", RECENT, -1_500),
    ...monthly("Acme Payroll", "01", RECENT, 250_000),
  ]);
  await f.decide("city power|c1", "confirmed", OLD);
  await f.decide("streamly|c1", "rejected", OLD);
  await f.decide("acme payroll|c1", "confirmed", OLD);
  return f;
};

const states = async (f: Awaited<ReturnType<typeof household>>) =>
  Object.fromEntries((await f.rows()).map((r) => [r.name, r.state]));

const BOTH = { "Acme Payroll": "confirmed", "City Power": "confirmed", Streamly: "dismissed" };

const failing = (f: Awaited<ReturnType<typeof household>>) =>
  vi.spyOn(f.db, "batch").mockRejectedValue(new Error("D1 is busy"));

describe("carrying bill decisions to the schedule", () => {
  it("adds them on the first read, with kind, sign, cadence and date from the charges", async () => {
    const f = await household();
    const read = await f.send("GET", "/schedule");
    expect(read.status).toBe(200);
    expect(await states(f)).toEqual(BOTH);
    const byName = Object.fromEntries((await f.rows()).map((r) => [r.name, r]));
    expect(byName["Acme Payroll"]).toMatchObject({ kind: "paycheck", amount_cents: 250_000 });
    expect(byName["City Power"]).toMatchObject({ kind: "subscription", amount_cents: -9_000 });
    expect(JSON.parse(byName["City Power"]?.cadence_json)).toEqual({
      every: "month",
      interval: 1,
      day: 5,
    });
    expect(byName["City Power"]?.anchor).toBe("2030-02-05");
  });

  it("runs before the first sync, and sync never suggests a rejected one", async () => {
    const f = await household();
    await f.sync();
    expect(await states(f)).toEqual(BOTH);
  });

  it("moves the rows once for two requests at the same moment", async () => {
    const f = await household();
    await Promise.all([f.send("GET", "/schedule"), f.send("GET", "/schedule")]);
    expect((await f.rows()).length).toBe(3);
    const batches = await f.db.prepare("SELECT * FROM change_batches").all();
    expect(batches.results.length).toBe(1);
  });

  it("answers from the old decisions when the write fails, and tries again", async () => {
    const f = await household();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const batch = failing(f);
    const entries = await f.ledger.scheduleEntries();
    expect(entries.map((e) => [e.name, e.state])).toEqual(Object.entries(BOTH));
    expect((await f.send("GET", "/schedule")).status).toBe(200);
    expect(await f.rows()).toEqual([]);
    expect(log).toHaveBeenCalled();
    batch.mockRestore();
    await f.ledger.scheduleEntries();
    expect(await states(f)).toEqual(BOTH);
    log.mockRestore();
  });

  it("answers with the stored entries when the old rows cannot be read", async () => {
    const f = await household();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await f.db.prepare("ALTER TABLE category_merges RENAME TO gone").run();
    expect(await f.ledger.scheduleEntries()).toEqual([]);
    await f.db.prepare("ALTER TABLE gone RENAME TO category_merges").run();
    expect((await f.ledger.scheduleEntries()).length).toBe(3);
    log.mockRestore();
  });

  it("is one change in Activity that Undo refuses, so the old decisions are never lost", async () => {
    const f = await household();
    await f.ledger.scheduleEntries();
    const before = await f.rows();
    const { results } = await f.db.prepare("SELECT id, actor_json FROM change_batches").all<{
      id: string;
      actor_json: string;
    }>();
    expect(results.map((r) => JSON.parse(r.actor_json))).toEqual([
      { kind: "sync", source: "schedule-move" },
    ]);
    expect((await f.send("POST", `/changes/${results[0]?.id}/undo`)).status).not.toBe(200);
    expect(await f.rows()).toEqual(before);
  });

  it("adds nothing twice on a second start with nothing newer, for one cheap read", async () => {
    const f = await household();
    await f.ledger.scheduleEntries();
    const before = await f.rows();
    const prepare = vi.spyOn(f.db, "prepare");
    await f.ledger.scheduleEntries();
    expect(prepare.mock.calls.length).toBe(2);
    prepare.mockRestore();
    expect(await f.rows()).toEqual(before);
  });

  it("lets an entry the owner added first win, and changes no field of it", async () => {
    const f = await household();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const batch = failing(f);
    await f.ledger.scheduleEntries();
    batch.mockRestore();
    log.mockRestore();
    await f.db
      .prepare(
        `INSERT INTO schedule_entries (id, kind, name, payees_json, amount_cents, amount_varies,
           cadence_json, anchor, state, dismissed_edits_json, updated_at)
         VALUES ('manual:1', 'bill', 'Power', '["City Power"]', -100, 0,
           '{"every":"month","interval":1,"day":9}', '2030-02-09', 'confirmed', '[]', ?)`,
      )
      .bind("2030-02-01T11:00:00.000Z")
      .run();
    await f.ledger.scheduleEntries();
    const power = (await f.rows()).filter((r) => r.payees_json.includes("City Power"));
    expect(power.map((r) => [r.id, r.amount_cents])).toEqual([["manual:1", -100]]);
  });

  it("carries a decision made in the old app after a rollback", async () => {
    const f = await household();
    await f.ledger.scheduleEntries();
    f.clock.at = "2030-02-10T12:00:00.000Z";
    await f.decide("city power|c1", "rejected", "2030-02-05T00:00:00.000Z");
    await f.ledger.scheduleEntries();
    expect(await states(f)).toEqual({ ...BOTH, "City Power": "dismissed" });
    expect((await f.rows()).length).toBe(3);
  });

  it("adds a bill first confirmed in the old app after a rollback", async () => {
    const f = await household();
    await f.ledger.scheduleEntries();
    await f.ledger.upsertTransactions(monthly("Water Works", "12", RECENT, -4_000));
    await f.decide("water works|c1", "confirmed", "2030-02-05T00:00:00.000Z");
    await f.ledger.scheduleEntries();
    expect((await states(f))["Water Works"]).toBe("confirmed");
  });

  const edit = async (f: Awaited<ReturnType<typeof household>>, at: string) => {
    await f.ledger.scheduleEntries();
    f.clock.at = at;
    const power = (await f.rows()).find((r) => r.name === "City Power");
    const saved = await f.send("PATCH", `/schedule/${power?.id}`, { amountCents: -9_500 });
    expect(saved.status).toBe(200);
    return String(power?.id);
  };

  it.each([
    ["the old app decided before the new edit", "2030-02-05T00:00:00.000Z", "confirmed"],
    ["the old app decided after the new edit", "2030-02-15T00:00:00.000Z", "dismissed"],
    ["the two have the same time", "2030-02-10T12:00:00.000Z", "confirmed"],
  ])("takes the later one when %s", async (_, decidedAt, state) => {
    const f = await household();
    await edit(f, "2030-02-10T12:00:00.000Z");
    await f.decide("city power|c1", "rejected", decidedAt);
    await f.ledger.scheduleEntries();
    const power = (await f.rows()).find((r) => r.name === "City Power");
    expect(power).toMatchObject({ state, amount_cents: -9_500 });
  });

  it.each([
    ["before", "2030-02-05T00:00:00.000Z", 0],
    ["after", "2030-02-15T00:00:00.000Z", 1],
  ])("takes the later one when decided %s the new delete", async (_, decidedAt, count) => {
    const f = await household();
    await f.ledger.scheduleEntries();
    f.clock.at = "2030-02-10T12:00:00.000Z";
    const power = (await f.rows()).find((r) => r.name === "City Power");
    expect((await f.send("DELETE", `/schedule/${power?.id}`)).status).toBe(200);
    await f.decide("city power|c1", "confirmed", decidedAt);
    await f.ledger.scheduleEntries();
    expect((await f.rows()).filter((r) => r.name === "City Power").length).toBe(count);
  });

  it("carries a second decision with the same time as the newest one", async () => {
    const f = await household();
    await f.ledger.scheduleEntries();
    await f.ledger.upsertTransactions(monthly("Water Works", "12", RECENT, -4_000));
    await f.decide("water works|c1", "confirmed", OLD);
    await f.ledger.scheduleEntries();
    expect((await states(f))["Water Works"]).toBe("confirmed");
    const prepare = vi.spyOn(f.db, "prepare");
    await f.ledger.scheduleEntries();
    expect(prepare.mock.calls.length).toBe(2);
  });

  it("uses an imported stream only when recent charges support it", async () => {
    const f = await carryFixture();
    await f.ledger.upsertTransactions(monthly("Gym", "03", ["2030-01"], -3_000));
    await f.ledger.replaceRecurring("monarch", [
      { ...gym, id: "s1" },
      { ...gym, id: "s2", merchant: "Closed Club" },
    ]);
    await f.ledger.scheduleEntries();
    expect((await f.rows()).map((r) => [r.name, r.state])).toEqual([["Gym", "suggested"]]);
    await f.sync();
    expect((await f.rows()).length).toBe(1);
  });
});

const gym = {
  merchant: "Gym",
  cadence: "monthly",
  amountCents: -3_000,
  accountId: "a1",
  categoryId: "c1",
  lastDate: "2030-01-03",
  nextDate: "2030-02-03",
} as const;
