import { describe, expect, it } from "vitest";
import { SOME } from "../../test/mcp/write-fixture.ts";
import { POWER, scheduleFixture } from "../../test/schedule.ts";

type Fixture = Awaited<ReturnType<typeof scheduleFixture>>;

const hidden = { ok: false, error: { code: "not_found" } };

const rename = async (f: Fixture, id: string, fields: object) => {
  const res = await f.send("PATCH", `/schedule/${encodeURIComponent(id)}`, fields);
  return res.body.changeId as string;
};

const added = async (accountId: string) => {
  const f = await scheduleFixture();
  const { ids } = await f.add({ ...POWER, accountId });
  return { f, id: ids[0] as string };
};

/** What a connection limited to a1 and a3 reads in the change log. */
const seen = async (f: Fixture) =>
  JSON.stringify(await f.call("list_changes", { response_format: "detailed" }, SOME));

const undo = (f: Fixture, args: object) => f.call("undo_change", args, SOME);

describe("account limits on one-field schedule edits", () => {
  it("lets a limited connection see and undo an edit in its own account", async () => {
    const { f, id } = await added("a1");
    const change = await rename(f, id, { name: "Mine" });
    expect(await seen(f)).toContain("Mine");
    expect((await undo(f, { change_id: change })).ok).toBe(true);
    expect(await f.stored()).toMatchObject([{ name: "City Power" }]);
  });

  it("hides an edit of an outside entry from the log and every undo", async () => {
    const { f, id } = await added("a2");
    const change = await rename(f, id, { name: "Secret" });
    expect(await seen(f)).not.toContain("Secret");
    for (const args of [{ change_id: change }, { change_ids: [change] }])
      expect(await undo(f, args)).toMatchObject(hidden);
    expect(await f.stored()).toMatchObject([{ name: "Secret" }]);
  });

  it("keeps both accounts of a move, and the account of a deleted entry", async () => {
    const { f, id } = await added("a2");
    const before = await rename(f, id, { name: "Old" });
    await rename(f, id, { accountId: "a1" });
    expect(await seen(f)).not.toContain('"Old"');
    const after = await rename(f, id, { name: "New" });
    await rename(f, id, { accountId: "a2" });
    for (const change of [before, after])
      expect(await undo(f, { change_id: change })).toMatchObject(hidden);
    await f.send("DELETE", `/schedule/${encodeURIComponent(id)}`);
    expect(await seen(f)).not.toContain('"New"');
  });
});
