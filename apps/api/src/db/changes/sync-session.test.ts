import { describe, expect, it } from "vitest";
import { changeFixture, dump } from "../../../test/changes/fixture.ts";
import {
  type FakeChunk,
  fakeApply,
  MONARCH_ACTOR,
  SYNC_ACTOR,
} from "../../../test/sync/sync-command.ts";

const RUN = "run-1";

const chunks: FakeChunk[] = [
  {
    rows: [
      { id: "t1", amount: -1_111 },
      { id: "n1", amount: -500 },
    ],
    remove: ["t3"],
  },
  {
    rows: [{ id: "n2", amount: -700 }],
    closeAccount: "a1",
    link: { plaidAccountId: "p1", monarchAccountId: "a1" },
  },
];

const runSync = async (
  ledger: Awaited<ReturnType<typeof changeFixture>>["ledger"],
  actor = SYNC_ACTOR,
) => {
  for (const chunk of chunks)
    expect((await ledger.run(fakeApply, chunk, { actor, sessionId: RUN })).ok).toBe(true);
};

describe("sync sessions", () => {
  it("stamps every chunk batch with the run id", async () => {
    const { ledger } = await changeFixture();
    await runSync(ledger);
    const page = await ledger.changes(null, 10, { sessionId: RUN });
    expect(page.batches).toHaveLength(2);
    expect(page.batches.every((b) => b.actor.kind === "sync")).toBe(true);
  });

  it("undoes the whole run back to the starting state", async () => {
    const { db, ledger } = await changeFixture();
    const start = await dump(db);
    await runSync(ledger);
    expect(await dump(db)).not.toEqual(start);
    const outcome = await ledger.undoSession(RUN, { allowSync: true });
    expect(outcome).toMatchObject({ kind: "done", skipped: [] });
    expect(await dump(db)).toEqual(start);
  });

  it("skips and reports rows the user edited since", async () => {
    const { db, ledger } = await changeFixture();
    await runSync(ledger);
    await ledger.setOverride("n1", { notes: "mine" });
    await ledger.run(
      {
        ...fakeApply,
        name: "edit",
        plan: () => ({
          ok: true,
          plan: {
            ops: [
              {
                kind: "update",
                table: "transactions",
                key: { id: "t1" },
                values: { merchant: "Renamed" },
              },
            ],
          },
        }),
      },
      null,
    );
    const outcome = await ledger.undoSession(RUN, { allowSync: true });
    if (outcome.kind !== "done") throw new Error(outcome.kind);
    expect(new Set(outcome.skipped.map((r) => r.entityId))).toEqual(new Set(["t1"]));
    const kept = await db
      .prepare("SELECT merchant, amount_cents FROM transactions WHERE id = 't1'")
      .first();
    expect(kept).toEqual({ merchant: "Renamed", amount_cents: -1_111 });
    const gone = await db.prepare("SELECT id FROM transactions WHERE id IN ('n1', 'n2')").all();
    expect(gone.results).toEqual([]);
  });

  it("refuses a sync session and a single chunk without allowSync", async () => {
    const { ledger } = await changeFixture();
    await runSync(ledger);
    expect(await ledger.undoSession(RUN)).toEqual({ kind: "sync" });
    const chunk = (await ledger.changes(null, 1, { sessionId: RUN })).batches[0];
    expect((await ledger.undoChange(chunk?.id ?? "", false)).kind).toBe("sync");
  });

  it("refuses Monarch batches even with allowSync", async () => {
    const { ledger } = await changeFixture();
    await runSync(ledger, MONARCH_ACTOR);
    expect(await ledger.undoSession(RUN, { allowSync: true })).toEqual({ kind: "sync" });
    const chunk = (await ledger.changes(null, 1, { sessionId: RUN })).batches[0];
    expect((await ledger.undoChange(chunk?.id ?? "", false, { allowSync: true })).kind).toBe(
      "sync",
    );
  });

  it("undoes a row two batches touched, in one write", async () => {
    const { db, ledger } = await changeFixture();
    const start = await dump(db);
    const twice: FakeChunk[] = [
      { rows: [{ id: "n1", amount: -500 }] },
      { rows: [{ id: "n1", amount: -900 }] },
    ];
    for (const chunk of twice)
      expect((await ledger.run(fakeApply, chunk, { actor: SYNC_ACTOR, sessionId: RUN })).ok).toBe(
        true,
      );
    const outcome = await ledger.undoSession(RUN, { allowSync: true });
    expect(outcome).toMatchObject({ kind: "done", skipped: [] });
    expect(await dump(db)).toEqual(start);
  });

  it("reports a second undo as already undone", async () => {
    const { ledger } = await changeFixture();
    await runSync(ledger);
    await ledger.undoSession(RUN, { allowSync: true });
    expect(await ledger.undoSession(RUN, { allowSync: true })).toEqual({ kind: "undone" });
  });
});
