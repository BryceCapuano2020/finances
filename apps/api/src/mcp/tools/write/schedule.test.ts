import { describe, expect, it } from "vitest";
import { SOME } from "../../../../test/mcp/write-fixture.ts";
import { testContext } from "../../../../test/mcp.ts";
import { call } from "../../../../test/mcp-read.ts";
import { POWER, scheduleFixture } from "../../../../test/schedule.ts";
import { listChanges } from "../read/changes.ts";
import { getSchedule } from "../read/schedule.ts";

type Fixture = Awaited<ReturnType<typeof scheduleFixture>>;

const NOW = new Date("2030-02-01T12:00:00Z");
const hidden = { ok: false, error: { code: "not_found" } };
const notAllowed = { ok: false, error: { code: "account_not_allowed" } };

const WATER = {
  kind: "bill",
  name: "Water Works",
  amount_cents: -4_000,
  cadence: { every: "month", interval: 1, day: 3 },
  anchor: "2030-01-03",
};

const done = async (f: Fixture, name: string, args: object, grant = {}) => {
  const out = await f.call(name, args, grant);
  if (!out.ok) throw new Error(JSON.stringify(out.error));
  return out.value;
};

const read = async (f: Fixture, args: object = {}, accountIds: "all" | string[] = "all") => {
  const { ctx } = testContext({ db: f.db, now: NOW, accountIds });
  const result = await call(getSchedule, args, ctx);
  expect(result.isError).toBeFalsy();
  return result.data as Record<string, any>;
};

const changes = async (f: Fixture, accountIds: string[]) => {
  const { ctx } = testContext({ db: f.db, now: NOW, accountIds });
  const result = await call(listChanges, { response_format: "detailed" }, ctx);
  return JSON.stringify(result.data);
};

describe("schedule tools", () => {
  it("adds by name, reads, edits, decides, deletes and undoes", async () => {
    const f = await scheduleFixture();
    await done(f, "save_schedule_entry", {
      entries: [{ ...WATER, account_id: "Everyday Checking", category_id: "Household" }],
    });
    const [entry] = await f.stored();
    expect(entry).toMatchObject({ accountId: "a1", categoryId: "c2", state: "confirmed" });
    const id = entry?.id as string;
    expect((await read(f)).entries).toMatchObject([
      { id, next_due: "2030-01-03", status: "late", yearly_cents: -48_000, suggested: false },
    ]);
    await done(f, "save_schedule_entry", { entries: [{ id, name: "Water" }] });
    await done(f, "decide_schedule_entry", { decisions: [{ id, decision: "end" }] });
    const gone = await done(f, "delete_schedule_entry", { ids: [id] });
    expect(await f.stored()).toEqual([]);
    await done(f, "undo_change", { change_id: gone.change_id });
    expect(await f.stored()).toMatchObject([{ id, name: "Water", endsOn: "2030-02-01" }]);
  });

  it("moves the plan with an edited amount, as the web does", async () => {
    const f = await scheduleFixture();
    const bill = { ...WATER, category_id: "Household" };
    const added = await done(f, "save_schedule_entry", {
      entries: [bill, { ...bill, name: "Gas Works", amount_cents: -1_000 }],
    });
    const planned = async () =>
      (await f.ledger.snapshot("2030-01-01", "2030-02-28")).budget.find(
        (l) => l.categoryId === "c2" && l.month === "2030-02",
      )?.plannedCents;
    await done(f, "set_plan", {
      month: "2030-02",
      lines: [{ category: "c2", planned_cents: 5_000 }],
    });
    const ids = (await f.stored()).map((e) => e.id);
    expect(added.rows_changed).toBe(2);
    await done(f, "save_schedule_entry", {
      entries: [
        { id: ids[0], amount_cents: -6_000 },
        { id: ids[1], amount_cents: -2_000 },
      ],
    });
    expect(await planned()).toBe(8_000);
  });

  it("previews without writing, and refuses a list with one bad item", async () => {
    const f = await scheduleFixture();
    const preview = await done(f, "save_schedule_entry", { entries: [WATER], dry_run: true });
    expect(preview.rows_changed).toBe(1);
    const bad = await f.call("save_schedule_entry", {
      entries: [WATER, { ...WATER, amount_cents: 1 }],
    });
    expect(bad.ok).toBe(false);
    const unknown = await f.call("delete_schedule_entry", { ids: ["nope"] });
    expect(unknown).toMatchObject(hidden);
    expect(await f.stored()).toEqual([]);
  });

  it("filters, marks suggestions and totals what is due before payday", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    await done(f, "save_schedule_entry", {
      entries: [
        WATER,
        {
          kind: "paycheck",
          name: "Employer",
          amount_cents: 200_000,
          cadence: { every: "month", interval: 1, day: 15 },
          anchor: "2030-02-15",
        },
      ],
    });
    const all = await read(f);
    expect(all.before_next_paycheck.paycheck.due_on).toBe("2030-02-15");
    expect(all.before_next_paycheck.total_cents).toBeGreaterThanOrEqual(4_000);
    expect((await read(f, { kind: "paycheck" })).entries).toHaveLength(1);
    expect((await read(f, { state: "suggested" })).entries).toMatchObject([
      { name: "Streamly", suggested: true },
    ]);
    expect((await read(f, { from: "2030-02-14", to: "2030-02-16" })).entries).toMatchObject([
      { name: "Employer" },
    ]);
  });

  it("leaves out and refuses entries in accounts the connection may not use", async () => {
    const f = await scheduleFixture();
    await f.add(
      { ...POWER, name: "Mine", accountId: "a1" },
      { ...POWER, name: "Theirs", accountId: "a2" },
      { ...POWER, name: "Open" },
    );
    const names = (await read(f, {}, ["a1"])).entries.map((e: { name: string }) => e.name);
    expect(names.sort()).toEqual(["Mine", "Open"]);
    const theirs = (await f.stored()).find((e) => e.name === "Theirs")?.id as string;
    for (const [name, args] of [
      ["save_schedule_entry", { entries: [{ id: theirs, name: "x" }] }],
      ["decide_schedule_entry", { decisions: [{ id: theirs, decision: "dismiss" }] }],
      ["delete_schedule_entry", { ids: [theirs] }],
    ] as const)
      expect(await f.call(name, args, SOME)).toMatchObject(notAllowed);
    const elsewhere = { entries: [{ ...WATER, account_id: "a2" }] };
    expect(await f.call("save_schedule_entry", elsewhere, SOME)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("dismisses a new name, leaves it out of the list and undoes", async () => {
    const f = await scheduleFixture();
    await f.history("2029-10-01");
    await f.add({ ...POWER, anchor: "2029-10-05" });
    const id = (await f.stored())[0]?.id as string;
    expect((await read(f)).edits).toMatchObject([{ entry_id: id, reason: "ended" }]);
    const ended = { id, decision: "dismiss-edit", reason: "ended", value: "2029-10-05" };
    const named = { id, decision: "dismiss-edit", reason: "payee", value: "Power Co." };
    const first = await done(f, "decide_schedule_entry", { decisions: [named] });
    await done(f, "decide_schedule_entry", { decisions: [ended] });
    expect((await read(f)).edits).toEqual([]);
    expect((await read(f)).entries[0].dismissed_edits).toEqual([
      { reason: "payee", value: "power" },
      { reason: "ended", value: "2029-10-05" },
    ]);
    expect(first.change_id).toBeTruthy();
  });

  it("brings a dismissed edit back with one undo", async () => {
    const f = await scheduleFixture();
    await f.history("2029-10-01");
    await f.add({ ...POWER, anchor: "2029-10-05" });
    const id = (await f.stored())[0]?.id as string;
    const ended = { id, decision: "dismiss-edit", reason: "ended", value: "2029-10-05" };
    const change = await done(f, "decide_schedule_entry", { decisions: [ended] });
    await done(f, "undo_change", { change_id: change.change_id });
    expect((await read(f)).edits).toMatchObject([{ reason: "ended" }]);
  });

  it("refuses to dismiss an edit for a hidden account", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, accountId: "a2" });
    const id = (await f.stored())[0]?.id as string;
    const decisions = [{ id, decision: "dismiss-edit", reason: "amount", value: -1 }];
    expect(await f.call("decide_schedule_entry", { decisions }, SOME)).toMatchObject(notAllowed);
    expect(await f.stored()).toMatchObject([{ dismissedEdits: [] }]);
  });

  it("lets a limited connection see and undo its own one-field edit", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, accountId: "a1" });
    const id = (await f.stored())[0]?.id as string;
    const edit = await done(f, "save_schedule_entry", { entries: [{ id, name: "Mine" }] }, SOME);
    expect(await changes(f, ["a1"])).toContain("Mine");
    await done(f, "undo_change", { change_id: edit.change_id }, SOME);
    expect(await f.stored()).toMatchObject([{ name: "City Power" }]);
  });

  it("hides a one-field edit of an outside entry from every way to read or undo it", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, accountId: "a2" });
    const id = (await f.stored())[0]?.id as string;
    const edit = await done(f, "save_schedule_entry", { entries: [{ id, name: "Secret" }] });
    const change = edit.change_id as string;
    expect(await changes(f, ["a1"])).not.toContain("Secret");
    for (const args of [
      { change_id: change },
      { change_ids: [change] },
      { session_id: "session-1" },
    ])
      expect(await f.call("undo_change", args, SOME)).toMatchObject(hidden);
    expect(await f.stored()).toMatchObject([{ name: "Secret" }]);
  });

  it.each([
    { from: "2030-01-01", to: "9999-12-31" },
    { to: "0001-01-05" },
    { from: "2030-02-01", to: "2030-01-01" },
  ])("refuses the range %j", async (range) => {
    const f = await scheduleFixture();
    const { ctx } = testContext({ db: f.db, now: NOW });
    expect((await call(getSchedule, range, ctx)).isError).toBe(true);
  });

  it("adds past a hidden suggestion that shares a payee, and leaves it", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    await f.db.batch([f.db.prepare("UPDATE schedule_entries SET account_id = 'a2'")]);
    const added = { ...WATER, kind: "subscription", name: "Streamly", account_id: "a1" };
    await done(f, "save_schedule_entry", { entries: [added] }, SOME);
    expect((await f.stored()).map((e) => e.state).sort()).toEqual(["confirmed", "suggested"]);
  });

  it("says nothing about a hidden entry but that it may not be changed", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, accountId: "a2" });
    const id = (await f.stored())[0]?.id as string;
    for (const [name, args] of [
      ["save_schedule_entry", { entries: [{ id, amount_cents: 5 }] }],
      ["decide_schedule_entry", { decisions: [{ id, decision: "end", ends_on: "2029-01-01" }] }],
    ] as const)
      expect(await f.call(name, args, SOME)).toMatchObject(notAllowed);
  });

  it("keeps both accounts of a move, and the account of a deleted entry", async () => {
    const f = await scheduleFixture();
    await f.add({ ...POWER, accountId: "a2" });
    const id = (await f.stored())[0]?.id as string;
    const renamed = await done(f, "save_schedule_entry", { entries: [{ id, name: "Old" }] });
    await f.send("PATCH", `/schedule/${encodeURIComponent(id)}`, { accountId: "a1" });
    expect(await changes(f, ["a1"])).not.toContain('"Old"');
    const after = await done(f, "save_schedule_entry", { entries: [{ id, name: "New" }] });
    await f.send("PATCH", `/schedule/${encodeURIComponent(id)}`, { accountId: "a2" });
    for (const change of [renamed.change_id, after.change_id])
      expect(await f.call("undo_change", { change_id: change }, SOME)).toMatchObject(hidden);
    await f.send("DELETE", `/schedule/${encodeURIComponent(id)}`);
    expect(await changes(f, ["a1"])).not.toContain('"New"');
  });
});
