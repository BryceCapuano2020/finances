import { describe, expect, it } from "vitest";
import { SOME, writeFixture } from "../../../../test/mcp/write-fixture.ts";

const OUTSIDE = "t3";
const INSIDE = "t1";

const notesOf = async (f: Awaited<ReturnType<typeof writeFixture>>, id: string) =>
  (await f.ledger.transactionById(id))?.notes;

const edit = async (f: Awaited<ReturnType<typeof writeFixture>>, id: string, notes: string) => {
  const done = await f.call("update_transactions", { ids: [id], set: { notes } });
  if (!done.ok) throw new Error(JSON.stringify(done));
  return done.value.change_id as string;
};

const hidden = { ok: false, error: { code: "not_found" } };

describe("undo_change for a connection scoped to accounts a1 and a3", () => {
  it("refuses a whole session when its oldest batch is outside, past 200 batches", async () => {
    const f = await writeFixture();
    await edit(f, OUTSIDE, "OUT0");
    await f.db
      .prepare(
        `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 205)
         INSERT INTO change_batches (id, at, actor_json, session_id)
         SELECT 'filler' || i, '2030-02-01T12:00:00Z', '{"kind":"user"}', 'session-1' FROM n`,
      )
      .run();
    expect(await f.call("undo_change", { session_id: "session-1" }, SOME)).toMatchObject(hidden);
    expect(
      await f.call("undo_change", { session_id: "session-1", dry_run: true }, SOME),
    ).toMatchObject(hidden);
    expect(await notesOf(f, OUTSIDE)).toBe("OUT0");
  }, 60_000);

  it("never shows an outside id when a stale change is previewed", async () => {
    const f = await writeFixture();
    const first = await edit(f, OUTSIDE, "one");
    const second = await edit(f, OUTSIDE, "two");
    for (const args of [{ change_id: first }, { change_ids: [first, second] }]) {
      const outcome = await f.call("undo_change", { ...args, dry_run: true }, SOME);
      expect(outcome).toMatchObject(hidden);
      expect(JSON.stringify(outcome)).not.toContain(OUTSIDE);
    }
  });

  it("answers an outside change like one that does not exist", async () => {
    const f = await writeFixture();
    const outside = await edit(f, OUTSIDE, "one");
    await f.call("undo_change", { change_id: outside });
    const answers = await Promise.all(
      [outside, "no-such-change"].map((id) => f.call("undo_change", { change_id: id }, SOME)),
    );
    expect(answers[0]).toEqual(answers[1]);
    expect(answers[0]).toMatchObject(hidden);
  });

  it("still undoes a change on its own accounts", async () => {
    const f = await writeFixture();
    const id = await edit(f, INSIDE, "mine");
    expect((await f.call("undo_change", { change_id: id }, SOME)).ok).toBe(true);
    expect(await notesOf(f, INSIDE)).toBe("");
  });
});
