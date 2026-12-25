import { describe, expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import type { Outcome } from "../../contract.ts";
import { getRun as getRunTool } from "../read/run.ts";

const RUN = "close-the-month-2030-12-02";
const NAME = "Close the month";

const value = <T>(o: Outcome<T>): T => {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o.value;
};

const code = (o: Outcome<unknown>) => (o.ok ? "ok" : o.error.code);

const update = (f: WriteFixture, id: string, extra: Record<string, unknown> = {}, grant = {}) =>
  f.call("update_transactions", { ids: [id], set: { notes: `n-${id}` }, ...extra }, grant);

const start = (f: WriteFixture, runId = RUN, name = NAME, grant = {}) =>
  f.call("start_run", { run_id: runId, name }, grant);

interface RunView {
  run_id: string;
  name: string;
  session_id: string;
  started_at: string;
  agent: string;
  last_change_at: string | null;
  change_count: number;
  rows_changed: number;
  undone: boolean;
  rows: { change_id: string; run_id?: string; run_name?: string; session?: string }[];
  next_cursor: string | null;
}

const getRun = async (f: WriteFixture, runId = RUN, grant = {}) =>
  (await f.call("get_run", { run_id: runId }, grant)) as unknown as Outcome<RunView>;

const runOk = async (f: WriteFixture, runId = RUN) => value(await getRun(f, runId));

const count = async (f: WriteFixture, table: string) =>
  (await f.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n;

describe("writes in a run", () => {
  it("refuses a run_id no run has, names start_run and writes nothing", async () => {
    const f = await writeFixture();
    const out = await update(f, "t1", { run_id: RUN });
    expect(!out.ok && out.error).toMatchObject({
      code: "not_found",
      fix: expect.stringContaining("start_run"),
    });
    expect(await f.batches()).toHaveLength(0);
  });

  it("refuses a run_id with spaces, 101 characters or a leading dash", async () => {
    const f = await writeFixture();
    for (const bad of ["has space", "a".repeat(101), "-lead", ""])
      expect(code(await update(f, "t1", { run_id: bad })), bad).toBe("invalid_input");
    expect(code(await start(f, "has space"))).toBe("invalid_input");
    expect(code(await start(f, RUN, "x".repeat(61)))).toBe("invalid_input");
  });

  it("starts a run that is empty and logs no batch", async () => {
    const f = await writeFixture();
    const started = value(await start(f));
    expect(started).toMatchObject({ change_id: null, rows_changed: 0, summary: `Started ${NAME}` });
    expect(await runOk(f)).toMatchObject({
      run_id: RUN,
      name: NAME,
      change_count: 0,
      rows_changed: 0,
      undone: false,
      last_change_at: null,
      agent: "Test agent",
      rows: [],
    });
    expect(await f.batches()).toHaveLength(0);
  });

  it("repeats start_run safely and conflicts on another name", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await start(f));
    expect(await count(f, "agent_runs")).toBe(1);
    expect(code(await start(f, RUN, "Other"))).toBe("conflict");
  });

  it("keeps the same run_id apart on two connections", async () => {
    const f = await writeFixture();
    value(await start(f, RUN, NAME, { connectionId: "conn-1" }));
    value(await start(f, RUN, NAME, { connectionId: "conn-2" }));
    const one = await runOk(f);
    const two = value(await getRun(f, RUN, { connectionId: "conn-2" }));
    expect(one.session_id).not.toBe(two.session_id);
    value(await update(f, "t1", { run_id: RUN }, { connectionId: "conn-1" }));
    expect(await getRun(f, RUN, { connectionId: "conn-3" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    const refused = await f.call(
      "undo_change",
      { session_id: one.session_id },
      { connectionId: "conn-2" },
    );
    expect(code(refused)).toBe("not_found");
    expect((await runOk(f)).undone).toBe(false);
  });

  it("ignores a session header that names another connection's run", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    const { session_id } = await runOk(f);
    value(await update(f, "t2", {}, { connectionId: "conn-2", sessionId: session_id }));
    expect((await runOk(f)).change_count).toBe(1);
    value(await f.call("undo_change", { session_id }));
    expect((await runOk(f)).undone).toBe(true);
  });

  it("keeps another connection off a run's change after it was undone and redone", async () => {
    const f = await writeFixture();
    value(await start(f));
    const x = value(await update(f, "t1", { run_id: RUN }));
    const undone = value(await f.call("undo_change", { change_id: x.change_id }));
    const other = { connectionId: "conn-2" };
    const redo = { change_id: undone.change_id };
    expect(code(await f.call("undo_change", redo, other))).toBe("not_found");
    const redone = value(await f.call("undo_change", redo));
    const again = { change_id: redone.change_id };
    expect(code(await f.call("undo_change", again, other))).toBe("not_found");
    expect(code(await f.call("undo_change", { change_ids: [redone.change_id] }, other))).toBe(
      "not_found",
    );
    value(await f.call("undo_change", again));
  });

  it("keeps another connection off a grouped undo that holds a run's change", async () => {
    const f = await writeFixture();
    value(await start(f));
    const x = value(await update(f, "t1", { run_id: RUN }));
    const newer = value(await update(f, "t2"));
    const group = value(
      await f.call("undo_change", { change_ids: [x.change_id, newer.change_id] }),
    );
    const other = { connectionId: "conn-2" };
    const redo = { change_id: group.change_id };
    expect(code(await f.call("undo_change", redo, other))).toBe("not_found");
    const redone = value(await f.call("undo_change", redo));
    expect(code(await f.call("undo_change", { change_id: redone.change_id }, other))).toBe(
      "not_found",
    );
  });

  it("writes every batch of a run under the run's session and logs run_id and run_name", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }, { sessionId: "mcp-a" }));
    value(await update(f, "t2", { run_id: RUN }, { sessionId: "mcp-b" }));
    value(await update(f, "t3", {}, { sessionId: "mcp-a" }));
    const run = await runOk(f);
    const sessions = (await f.batches()).map((b) => b.sessionId);
    expect(sessions.filter((s) => s === run.session_id)).toHaveLength(2);
    expect(sessions[0]).not.toBe(run.session_id);
    expect(run).toMatchObject({ change_count: 2, rows_changed: 2 });
    expect(run.rows.every((r) => r.run_id === RUN && r.run_name === NAME)).toBe(true);
    const listed = value(
      (await f.call("list_changes", { session: run.session_id })) as unknown as Outcome<{
        rows: unknown[];
      }>,
    );
    expect(listed.rows).toEqual(run.rows);
    const all = value(
      (await f.call("list_changes", {})) as unknown as Outcome<{ rows: { run_id?: string }[] }>,
    );
    expect(all.rows.filter((r) => r.run_id === undefined)).toHaveLength(1);
  });

  it("returns exactly the documented fields from get_run", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    expect(Object.keys(await runOk(f)).sort()).toEqual(
      [
        "agent",
        "change_count",
        "last_change_at",
        "name",
        "next_cursor",
        "rows",
        "rows_changed",
        "run_id",
        "session_id",
        "started_at",
        "undone",
      ].sort(),
    );
  });

  it("replays a key with the first change_id and refuses it with another run_id", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await start(f, "other-run"));
    const first = value(await update(f, "t1", { run_id: RUN, idempotency_key: "k" }));
    const again = value(await update(f, "t1", { run_id: RUN, idempotency_key: "k" }));
    expect(again).toEqual(first);
    expect(await f.batches()).toHaveLength(1);
    const other = await update(f, "t1", { run_id: "other-run", idempotency_key: "k" });
    expect(code(other)).toBe("idempotency_conflict");
    const none = await update(f, "t1", { idempotency_key: "k" });
    expect(code(none)).toBe("idempotency_conflict");
    expect(await f.batches()).toHaveLength(1);
  });

  it("undoes the whole run in one call and then refuses a new start", async () => {
    const f = await writeFixture();
    const before = await f.dump();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    value(await update(f, "t2", { run_id: RUN }));
    expect(await f.dump()).not.toEqual(before);
    const run = await runOk(f);
    value(await f.call("undo_change", { session_id: run.session_id }));
    expect(await f.dump()).toEqual(before);
    expect((await runOk(f)).undone).toBe(true);
    expect(code(await f.call("undo_change", { session_id: run.session_id }))).toBe(
      "already_undone",
    );
    expect(code(await start(f))).toBe("conflict");
  });

  it("leaves an undone write undone when the run is undone", async () => {
    const f = await writeFixture();
    const before = await f.dump();
    value(await start(f));
    const x = value(await update(f, "t1", { run_id: RUN }));
    value(await update(f, "t2", { run_id: RUN }));
    value(await f.call("undo_change", { change_id: x.change_id, run_id: RUN }));
    const run = await runOk(f);
    value(await f.call("undo_change", { session_id: run.session_id }));
    expect(await f.dump()).toEqual(before);
    expect((await runOk(f)).undone).toBe(true);
  });

  it("nets a write, its undo and the undo of that undo", async () => {
    const f = await writeFixture();
    const before = await f.dump();
    value(await start(f));
    const x = value(await update(f, "t1", { run_id: RUN }));
    const u = value(await f.call("undo_change", { change_id: x.change_id, run_id: RUN }));
    value(await f.call("undo_change", { change_id: u.change_id, run_id: RUN }));
    const run = await runOk(f);
    const out = value(await f.call("undo_change", { session_id: run.session_id }));
    expect(out.rows_changed).toBeGreaterThan(0);
    expect(await f.dump()).toEqual(before);
  });

  it("keeps earlier batches when the daily cap stops a later write", async () => {
    const f = await writeFixture();
    const grant = { dailyRowCap: 1 };
    value(await start(f, RUN, NAME, grant));
    value(await update(f, "t1", { run_id: RUN }, grant));
    const refused = await update(f, "t2", { run_id: RUN }, grant);
    expect(code(refused)).toBe("daily_limit");
    expect(await runOk(f)).toMatchObject({ change_count: 1, rows_changed: 1 });
    const before = await f.dump();
    const run = await runOk(f);
    value(await f.call("undo_change", { session_id: run.session_id }, grant));
    expect(await f.dump()).not.toEqual(before);
  });

  it("does not let a write without run_id join the run inside 30 minutes", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    value(await update(f, "t2"));
    const run = await runOk(f);
    const [newest] = await f.batches();
    expect(newest?.sessionId).not.toBe(run.session_id);
    expect(run.change_count).toBe(1);
  });

  it("refuses a write to an undone run with conflict and leaves it undone", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    const run = await runOk(f);
    value(await f.call("undo_change", { session_id: run.session_id }));
    const before = await f.dump();
    const refused = await update(f, "t2", { run_id: RUN });
    expect(!refused.ok && refused.error).toMatchObject({
      code: "conflict",
      fix: "Use a new run_id",
    });
    expect(await f.dump()).toEqual(before);
    expect((await runOk(f)).undone).toBe(true);
  });

  it("accepts writes again when the undo of a run is itself undone", async () => {
    const f = await writeFixture();
    const id = "ok.run:1_2-3";
    value(await start(f, id));
    value(await update(f, "t1", { run_id: id, idempotency_key: "k1" }));
    value(
      await f.call("update_transactions", { ids: ["t2", "t3"], set: { notes: "b" }, run_id: id }),
    );
    const run = await runOk(f, id);
    value(await f.call("undo_change", { session_id: run.session_id }));
    expect((await runOk(f, id)).undone).toBe(true);
    const undos = (await f.batches()).filter((b) => b.undoes);
    expect(undos).toHaveLength(2);
    for (const u of undos) value(await f.call("undo_change", { change_id: u.id }));
    expect((await runOk(f, id)).undone).toBe(false);
    value(await update(f, "t5", { run_id: id }));
    expect(await start(f, id)).toMatchObject({ ok: true });
  });

  const agree = async (
    f: Awaited<ReturnType<typeof writeFixture>>,
    id: string,
    undone: boolean,
  ) => {
    expect((await runOk(f, id)).undone, "get_run").toBe(undone);
    const started = await start(f, id);
    expect(started.ok, "start_run").toBe(!undone);
    const written = await update(f, "t5", { run_id: id, idempotency_key: `k-${Math.random()}` });
    expect(written.ok, "write").toBe(!undone);
    if (written.ok) value(await f.call("undo_change", { change_id: written.value.change_id }));
  };

  it("reads undone, refuses writes, accepts again and refuses again across undo, redo, undo", async () => {
    const f = await writeFixture();
    const id = "again";
    value(await start(f, id));
    value(await update(f, "t1", { run_id: id }));
    const { session_id } = await runOk(f, id);
    value(await f.call("undo_change", { session_id }));
    await agree(f, id, true);
    const undos = (await f.batches()).filter((b) => b.undoes);
    for (const u of undos) value(await f.call("undo_change", { change_id: u.id }));
    await agree(f, id, false);
    value(await f.call("undo_change", { session_id }));
    await agree(f, id, true);
  });

  it("treats a partly redone run as live", async () => {
    const f = await writeFixture();
    const id = "partly";
    value(await start(f, id));
    value(await update(f, "t1", { run_id: id }));
    value(await update(f, "t2", { run_id: id }));
    const { session_id } = await runOk(f, id);
    value(await f.call("undo_change", { session_id }));
    const undos = (await f.batches()).filter((b) => b.undoes);
    expect(undos).toHaveLength(2);
    value(await f.call("undo_change", { change_id: undos[0]?.id }));
    await agree(f, id, false);
  });

  it("returns get_run output that matches its schema", async () => {
    const f = await writeFixture();
    value(await start(f));
    value(await update(f, "t1", { run_id: RUN }));
    expect(validateOutput(getRunTool, await runOk(f))).toBeNull();
  });
});
