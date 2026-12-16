import type { AgentCall } from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";
import { d1Ledger } from "../ledger.ts";
import { pruneChanges } from "./index.ts";

const setup = async () => {
  const fixture = await changeFixture();
  let at = "2030-12-02T09:00:00.000Z";
  const call = (connectionId: string, extra: Partial<AgentCall> = {}) =>
    d1Ledger(
      fixture.db,
      () => at,
      () => crypto.randomUUID(),
      { kind: "agent", clientId: "cli", name: "Claude", connectionId },
      { tool: "update_transactions", summary: "s", ...extra },
    );
  return { ...fixture, call, clock: (iso: string) => (at = iso) };
};

describe("agent runs in the change log", () => {
  it("puts a run's writes under its session, ahead of the header and the 30 minute rule", async () => {
    const { call, clock, ledger } = await setup();
    const run = call("c1");
    const started = await run.startRun("r1", "Close the month");
    expect(started.kind).toBe("created");
    const sessionId = started.kind === "created" ? started.run.sessionId : "";
    await call("c1", { runSessionId: sessionId, sessionId: "h1" }).setOverrides(["t1"], {
      notes: "a",
    });
    clock("2030-12-02T12:00:00.000Z");
    await call("c1", { runSessionId: sessionId, sessionId: "h2" }).setOverrides(["t2"], {
      notes: "b",
    });
    clock("2030-12-02T12:05:00.000Z");
    await call("c1").setOverrides(["t3"], { notes: "c" });
    const [c, b, a] = (await ledger.changes(null, 10)).batches;
    expect([a?.sessionId, b?.sessionId]).toEqual([sessionId, sessionId]);
    expect(c?.sessionId).not.toBe(sessionId);
    expect(a?.run).toEqual({ id: "r1", name: "Close the month" });
    expect(c?.run).toBeUndefined();
  });

  it("marks the run undone in the same write as the undo", async () => {
    const { call, ledger, db } = await setup();
    const started = await call("c1").startRun("r1", "Close");
    const sessionId = started.kind === "created" ? started.run.sessionId : "";
    await call("c1", { runSessionId: sessionId }).setOverrides(["t1"], { notes: "a" });
    expect(await ledger.runOf("r1")).toBeNull();
    expect((await call("c1").runOf("r1"))?.undone).toBe(false);
    await ledger.undoSession(sessionId);
    const row = await db.prepare("SELECT undone_at FROM agent_runs").first<{ undone_at: string }>();
    expect(row?.undone_at).toEqual(expect.any(String));
    expect(await call("c1").startRun("r1", "Close")).toEqual({ kind: "conflict" });
  });

  it("answers the same start again and refuses another name", async () => {
    const { call } = await setup();
    const first = await call("c1").startRun("r1", "Close");
    expect(await call("c1").startRun("r1", "Close")).toMatchObject({ kind: "same" });
    expect(await call("c1").startRun("r1", "Other")).toEqual({ kind: "conflict" });
    expect(first.kind).toBe("created");
  });

  it("prunes runs older than 12 months", async () => {
    const { call, db } = await setup();
    await call("c1").startRun("r1", "Close");
    await db.batch(pruneChanges(db, "2032-01-01T00:00:00.000Z"));
    expect(await db.prepare("SELECT COUNT(*) AS n FROM agent_runs").first()).toEqual({ n: 0 });
  });
});
