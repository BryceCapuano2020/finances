import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";
import { fakeApply, SYNC_ACTOR } from "../../../test/sync/sync-command.ts";
import { chunked } from "./chunks.ts";

const many = Array.from({ length: 450 }, (_, i) => ({ id: `n${i}`, amount: -100 - i }));

describe("runChunks", () => {
  it("splits items into chunks of the given size", () => {
    expect(chunked([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunked([], 2)).toEqual([]);
  });

  it("runs about 200 rows per batch inside one session", async () => {
    const { db, ledger } = await changeFixture();
    const outcome = await ledger.runChunks(fakeApply, many, (rows) => ({ rows }), {
      actor: SYNC_ACTOR,
      sessionId: "run-9",
    });
    expect(outcome).toMatchObject({ ok: true, count: 450 });
    const page = await ledger.changes(null, 10, { sessionId: "run-9" });
    expect(page.batches.map((b) => b.rows.length)).toEqual([50, 200, 200]);
    const total = await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>();
    expect(total?.n).toBe(453);
  });

  it("changes nothing on a dry run", async () => {
    const { db, ledger } = await changeFixture();
    const outcome = await ledger.runChunks(fakeApply, many, (rows) => ({ rows }), { dryRun: true });
    expect(outcome).toMatchObject({ ok: true, changeIds: [], count: 450 });
    const total = await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>();
    expect(total?.n).toBe(3);
  });

  it("stops at the first refused chunk and reports the batches already written", async () => {
    const { ledger } = await changeFixture();
    const refusing = {
      ...fakeApply,
      parse: (raw: unknown) =>
        (raw as { rows: { id: string }[] }).rows[0]?.id === "n200"
          ? { ok: false as const, error: "bad chunk" }
          : { ok: true as const, value: raw as never },
    };
    const outcome = await ledger.runChunks(refusing, many, (rows) => ({ rows }), {
      actor: SYNC_ACTOR,
      sessionId: "run-8",
    });
    expect(outcome).toMatchObject({ ok: false, code: "invalid_input" });
    expect(outcome.changeIds).toHaveLength(1);
    expect((await ledger.changes(null, 10, { sessionId: "run-8" })).batches).toHaveLength(1);
  });
});
