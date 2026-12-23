import { saveScheduleEntry } from "@finances/core";
import { describe, expect, it } from "vitest";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

describe("schedule routes", () => {
  it.each([
    ["DELETE", `/schedule/${"a".repeat(5000)}`, undefined, 404],
    [
      "POST",
      "/schedule/decide",
      { decisions: [{ id: "n".repeat(5000), decision: "dismiss" }] },
      404,
    ],
    ["POST", "/schedule", { entries: [{ ...POWER, ["k".repeat(5000)]: 1 }] }, 400],
  ])("keeps the %s %# error short", async (method, path, body, status) => {
    const f = await scheduleFixture();
    const res = await f.send(method, path, body);
    expect(res.status).toBe(status);
    expect(JSON.stringify(res.body).length).toBeLessThan(300);
  });

  it("adds, lists, edits, decides and deletes", async () => {
    const f = await scheduleFixture();
    const { ids } = await f.add(POWER);
    const [id] = ids as [string];
    expect(id).toMatch(/^manual:/);
    const path = `/schedule/${encodeURIComponent(id)}`;
    const list = await f.send("GET", "/schedule?from=2030-01-01&to=2030-02-28");
    expect(list.body.entries).toMatchObject([{ id, state: "confirmed", payees: ["City Power"] }]);
    expect(list.body.dues.map((d: { dueOn: string }) => d.dueOn)).toEqual([
      "2030-01-05",
      "2030-02-05",
    ]);
    expect(list.body.edits).toEqual([]);
    expect((await f.send("PATCH", path, { name: "Power" })).status).toBe(200);
    await f.send("POST", "/schedule/decide", { decisions: [{ id, decision: "dismiss" }] });
    expect(await f.stored()).toMatchObject([{ name: "Power", state: "dismissed" }]);
    expect((await f.send("DELETE", path)).body.changeId).toBeTruthy();
    expect(await f.stored()).toEqual([]);
  });

  it("writes nothing when one item of a list is bad", async () => {
    const f = await scheduleFixture();
    const res = await f.send("POST", "/schedule", {
      entries: [POWER, { ...POWER, amountCents: 9_000 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain("amountCents");
    const { ids } = await f.add(POWER);
    const decided = await f.send("POST", "/schedule/decide", {
      decisions: [
        { id: ids[0], decision: "dismiss" },
        { id: "nope", decision: "dismiss" },
      ],
    });
    expect(decided.status).toBe(404);
    expect(await f.stored()).toMatchObject([{ state: "confirmed" }]);
    expect(await f.batches()).toHaveLength(1);
  });

  it.each([
    ["POST", "/schedule", null],
    ["POST", "/schedule", { entries: "x" }],
    ["POST", "/schedule", { entries: [null] }],
    ["POST", "/schedule", { entries: [{ ...POWER, id: "manual:x" }] }],
    ["POST", "/schedule", { entries: [{ ...POWER, state: "dismissed" }] }],
    ["POST", "/schedule", { entries: [{ ...POWER, accountId: "nope" }] }],
    ["POST", "/schedule", { entries: [{ ...POWER, categoryId: "nope" }] }],
    ["PATCH", "/schedule/x", {}],
    ["PATCH", "/schedule/x", [1]],
    ["PATCH", "/schedule/x", { id: "y" }],
    ["POST", "/schedule/decide", { decisions: [null] }],
    ["GET", "/schedule?from=2030-13-01", undefined],
    ["GET", "/schedule?from=2030-02-01&to=2030-01-01", undefined],
    ["GET", "/schedule?from=2030-01-01&to=9999-12-31", undefined],
    ["GET", "/schedule?from=0001-01-01&to=0001-01-05", undefined],
    ["GET", "/schedule?from=2030-01-01&to=2036-01-01", undefined],
  ])("answers 400 to %s %s %j", async (method, path, body) => {
    const f = await scheduleFixture();
    expect((await f.send(method, path, body)).status).toBe(400);
  });

  it("answers 404 for an unknown id", async () => {
    const f = await scheduleFixture();
    expect((await f.send("PATCH", "/schedule/nope", { name: "x" })).status).toBe(404);
    expect((await f.send("DELETE", "/schedule/nope")).status).toBe(404);
  });

  it("undoes one call as one change from Activity", async () => {
    const f = await scheduleFixture();
    const { changeId } = await f.add(POWER, { ...POWER, name: "Water Works" });
    const [batch] = await f.batches();
    expect(batch?.rows.map((r) => [r.entity, r.label])).toEqual([
      ["setting", "City Power"],
      ["setting", "Water Works"],
    ]);
    expect(batch?.rows[0]?.entityId).toMatch(/^schedule:manual:/);
    expect((await f.send("POST", `/changes/${changeId}/undo`)).status).toBe(200);
    expect(await f.stored()).toEqual([]);
  });

  it("brings back the suggestion an added entry replaced", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const before = await f.stored();
    expect(before).toMatchObject([{ state: "suggested" }]);
    const { changeId } = await f.add({ ...POWER, kind: "subscription", name: "Streamly" });
    expect(await f.stored()).toMatchObject([{ state: "confirmed" }]);
    await f.send("POST", `/changes/${changeId}/undo`);
    expect(await f.stored()).toEqual(before);
  });

  it("refuses to undo a delete once sync suggested the same id again", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [found] = await f.stored();
    const gone = await f.send("DELETE", `/schedule/${encodeURIComponent(found?.id ?? "")}`);
    await f.suggest();
    expect((await f.stored()).map((e) => e.id)).toEqual([found?.id]);
    expect((await f.send("POST", `/changes/${gone.body.changeId}/undo`)).status).toBe(409);
  });
});

describe("dismissing a proposed edit", () => {
  const PAST = { ...POWER, anchor: "2025-01-05" };
  const range = "/schedule?from=2030-01-01&to=2030-01-31";

  it("drops it from the list, and one undo brings it back", async () => {
    const f = await scheduleFixture();
    await f.history("2025-01-02");
    const ids = ["manual:old"];
    const old = { ...PAST, id: ids[0], create: true };
    await f.ledger.run(saveScheduleEntry, { entries: [old], today: PAST.anchor });
    const offered = [{ entryId: ids[0], reason: "ended", endsOn: "2025-01-05" }];
    expect((await f.send("GET", range)).body.edits).toEqual(offered);
    const { body } = await f.send("POST", "/schedule/decide", {
      decisions: [{ id: ids[0], decision: "dismiss-edit", reason: "ended", value: "2025-01-05" }],
    });
    expect((await f.send("GET", range)).body.edits).toEqual([]);
    expect(await f.stored()).toMatchObject([{ state: "confirmed", endsOn: null }]);
    expect((await f.send("POST", `/changes/${body.changeId}/undo`)).status).toBe(200);
    expect((await f.send("GET", range)).body.edits).toEqual(offered);
  });

  it.each([
    {},
    { reason: "ended" },
    { value: "2025-01-05" },
    { reason: "gone", value: "2025-01-05" },
    { reason: "ended", value: -1 },
    { reason: "amount", value: "2025-01-05" },
    { reason: "payee", value: "###" },
    { reason: "payee", value: null },
  ])("answers 400 to %j and writes nothing", async (fields) => {
    const f = await scheduleFixture();
    const { ids } = await f.add(PAST);
    const decisions = [{ id: ids[0], decision: "dismiss-edit", ...fields }];
    expect((await f.send("POST", "/schedule/decide", { decisions })).status).toBe(400);
    expect(await f.stored()).toMatchObject([{ dismissedEdits: [] }]);
    expect(await f.batches()).toHaveLength(1);
  });

  it("answers 404 for an unknown entry", async () => {
    const f = await scheduleFixture();
    const decisions = [{ id: "nope", decision: "dismiss-edit", reason: "amount", value: -1 }];
    expect((await f.send("POST", "/schedule/decide", { decisions })).status).toBe(404);
    expect(await f.batches()).toHaveLength(0);
  });

  it("survives sync refreshing the suggestion it sits on", async () => {
    const f = await scheduleFixture();
    await f.suggest();
    const [found] = await f.stored();
    const dismissed = { id: found?.id, decision: "dismiss-edit", reason: "amount", value: -1 };
    await f.send("POST", "/schedule/decide", { decisions: [dismissed] });
    await f.db.batch([f.db.prepare("UPDATE schedule_entries SET amount_cents = -1")]);
    await f.suggest();
    expect(await f.stored()).toMatchObject([
      {
        state: "suggested",
        amountCents: -1_500,
        dismissedEdits: [{ reason: "amount", value: -1 }],
      },
    ]);
  });
});
