import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { pruneChanges } from "../../../db/changes/index.ts";
import type { Outcome, WriteResult } from "../../contract.ts";

const RUN = "close-the-month-2030-02-01";
const B = { connectionId: "conn-2" };
const C = { connectionId: "conn-3" };

const value = <T>(o: Outcome<T>): T => {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o.value;
};
const code = (o: Outcome<unknown>) => (o.ok ? "ok" : o.error.code);
const id = (o: Outcome<WriteResult>) => value(o).change_id as string;

const note = (f: WriteFixture, row: string, extra = {}, grant = {}) =>
  f.call("update_transactions", { ids: [row], set: { notes: `n-${row}` }, ...extra }, grant);
const start = async (f: WriteFixture, grant = {}) =>
  value(await f.call("start_run", { run_id: RUN, name: "Close the month" }, grant));
const inRun = async (f: WriteFixture, row: string, grant = {}) =>
  id(await note(f, row, { run_id: RUN }, grant));
const undo = (f: WriteFixture, changes: string[], grant = {}) =>
  f.call(
    "undo_change",
    changes.length === 1 ? { change_id: changes[0] } : { change_ids: changes },
    grant,
  );
const sessionOf = async (f: WriteFixture, changeId: string) =>
  (await f.batches()).find((b) => b.id === changeId)?.sessionId as string;
const own = async (f: WriteFixture) => {
  await start(f);
  return inRun(f, "t1");
};

describe("who may undo a run's change", () => {
  it("follows a group inside a group", async () => {
    const f = await writeFixture();
    const x = await own(f);
    const y = id(await note(f, "t2"));
    const first = id(await undo(f, [x, y]));
    const z = id(await note(f, "t3"));
    const second = id(await undo(f, [first, z]));
    expect(code(await undo(f, [second], B))).toBe("not_found");
    value(await undo(f, [second]));
  });

  it("leaves a group over two assistants' runs to the owner", async () => {
    const f = await writeFixture();
    const x = await own(f);
    await start(f, B);
    const y = await inRun(f, "t2", B);
    const group = await f.ledger.undoGroup([x, y]);
    if (group.kind !== "done") throw new Error(group.kind);
    const change = group.batch.id;
    for (const grant of [{}, B, C]) expect(code(await undo(f, [change], grant))).toBe("not_found");
    const redone = await f.ledger.undoChange(change, false);
    if (redone.kind !== "done") throw new Error(redone.kind);
    for (const grant of [{}, B])
      expect(code(await undo(f, [redone.batch.id], grant))).toBe("not_found");
    expect((await f.ledger.undoChange(redone.batch.id, false)).kind).toBe("done");
  });

  it("still holds after the run's own change has left the log", async () => {
    const f = await writeFixture();
    const x = await own(f);
    const undone = id(await undo(f, [x]));
    await f.db.prepare("DELETE FROM change_batches WHERE id = ?").bind(x).run();
    expect(code(await undo(f, [undone], B))).toBe("not_found");
  });
});

describe("the backfill of changes made before owners", () => {
  const migration = new URL("../../../../migrations/0620_change_owner.sql", import.meta.url);
  const backfill = async (f: WriteFixture) => {
    await f.db.prepare("UPDATE change_batches SET run_owner = NULL").run();
    for (const statement of readFileSync(migration, "utf8").split(";").slice(1))
      if (statement.trim()) await f.db.prepare(statement).run();
  };

  it("closes a redo of a run's change and a group that holds it", async () => {
    const f = await writeFixture();
    const x = await own(f);
    const y = id(await note(f, "t2"));
    const z = id(await note(f, "t3", { run_id: RUN }));
    const group = id(await undo(f, [x, y]));
    const redone = id(await undo(f, [id(await undo(f, [z]))]));
    await backfill(f);
    for (const change of [group, redone])
      expect(code(await undo(f, [change], B))).toBe("not_found");
    value(await undo(f, [group]));
  });

  it("leaves a group over two assistants' runs to the owner", async () => {
    const f = await writeFixture();
    const x = await own(f);
    await start(f, B);
    const y = await inRun(f, "t2", B);
    const group = await f.ledger.undoGroup([x, y]);
    if (group.kind !== "done") throw new Error(group.kind);
    await backfill(f);
    for (const grant of [{}, B])
      expect(code(await undo(f, [group.batch.id], grant))).toBe("not_found");
  });
});

describe("a session named in the header", () => {
  const joins = async (f: WriteFixture, session: string, grant = {}) =>
    (await sessionOf(f, id(await note(f, "t2", {}, { ...grant, sessionId: session })))) === session;

  it("is not taken from another assistant", async () => {
    const f = await writeFixture();
    const theirs = await sessionOf(f, id(await note(f, "t1")));
    expect(await joins(f, theirs, B)).toBe(false);
  });

  it("is not taken from the bank link or the owner", async () => {
    const f = await writeFixture();
    const change = id(await note(f, "t1"));
    await f.db
      .prepare("UPDATE change_batches SET connection_id = NULL, session_id = ? WHERE id = ?")
      .bind("link:item-1", change)
      .run();
    expect(await joins(f, "link:item-1")).toBe(false);
  });

  it("is taken when every change of it is this assistant's", async () => {
    const f = await writeFixture();
    const mine = await sessionOf(f, id(await note(f, "t1", {}, { sessionId: "mine" })));
    expect(mine).toBe("mine");
    expect(await joins(f, "mine")).toBe(true);
  });
});

describe("pruning runs", () => {
  const prune = async (f: WriteFixture) => {
    await f.db.prepare("UPDATE agent_runs SET started_at = '2001-01-01T00:00:00Z'").run();
    await f.db.prepare("UPDATE change_batches SET at = '2030-01-20T00:00:00Z'").run();
    await f.db.batch(pruneChanges(f.db, "2030-02-01T12:00:00Z"));
  };

  it("keeps a run while a change of it is left", async () => {
    const f = await writeFixture();
    await own(f);
    await prune(f);
    expect(code(await f.call("get_run", { run_id: RUN }))).toBe("ok");
  });

  it("drops an old run with no change left", async () => {
    const f = await writeFixture();
    await start(f);
    await prune(f);
    expect(code(await f.call("get_run", { run_id: RUN }))).toBe("not_found");
  });
});
