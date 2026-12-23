import { describe, expect, it } from "vitest";
import { writeFixture } from "../../../test/mcp/write-fixture.ts";
import { changeRoutes } from "../../routes/changes.ts";
import { d1Ledger } from "../ledger.ts";

type Way = "single" | "group" | "session";

const fixture = async () => {
  const f = await writeFixture();
  const store = d1Ledger(f.db);
  const latest = async () => (await store.changes(null, 1)).batches[0]?.id as string;
  const tag = await store.createTag("First");
  const first = await latest();
  await store.updateTag(tag.id, "Second");
  const originals = [first, await latest()];
  const inSession = (session: string, ids: string[]) =>
    f.db
      .prepare(
        "UPDATE change_batches SET session_id = ? WHERE id IN (SELECT value FROM json_each(?))",
      )
      .bind(session, JSON.stringify(ids))
      .run();
  const act = async (way: Way, ids: string[], session: string) => {
    const before = new Set((await store.changes(null, 200)).batches.map((b) => b.id));
    if (way === "single") for (const id of ids) await store.undoChange(id, false);
    else if (way === "group") await store.undoGroup(ids);
    else {
      await inSession(session, ids);
      await store.undoSession(session);
    }
    return (await store.changes(null, 200)).batches
      .map((b) => b.id)
      .filter((id) => !before.has(id));
  };
  const routeSays = async () => {
    const res = await changeRoutes(() => store).request("/changes?limit=200");
    const { batches } = (await res.json()) as { batches: { id: string; undoneBy?: string }[] };
    return originals.map((id) => batches.find((b) => b.id === id)?.undoneBy !== undefined);
  };
  const assistantSays = async () => {
    const out = (await f.call("list_changes", { limit: 100 })) as unknown as {
      value: { rows: { change_id: string; undone_by?: string }[] };
    };
    return originals.map(
      (id) => out.value.rows.find((b) => b.change_id === id)?.undone_by !== undefined,
    );
  };
  return { originals, act, routeSays, assistantSays };
};

const WAYS: Way[] = ["single", "group", "session"];

describe("the change log after a redo", () => {
  it.each(WAYS.flatMap((undo) => WAYS.map((redo) => ({ undo, redo }))))(
    "shows both changes as not undone after a $undo undo and a $redo redo",
    async ({ undo, redo }) => {
      const t = await fixture();
      const newestFirst = [...t.originals].reverse();
      const undone = await t.act(undo, newestFirst, "s-undo");
      expect(await t.routeSays()).toEqual([true, true]);
      expect(await t.assistantSays()).toEqual([true, true]);
      await t.act(redo, undone, "s-redo");
      expect(await t.routeSays()).toEqual([false, false]);
      expect(await t.assistantSays()).toEqual([false, false]);
      await t.act(undo, newestFirst, "s-again");
      expect(await t.routeSays()).toEqual([true, true]);
    },
  );
});

describe("a group that skips one change whole", () => {
  const two = async () => {
    const f = await writeFixture();
    const store = d1Ledger(f.db);
    const latest = async () => (await store.changes(null, 1)).batches[0]?.id as string;
    const tags = [await store.createTag("A"), await store.createTag("B")];
    const rename = async (i: number, name: string) => {
      await store.updateTag(tags[i]?.id as string, name);
      return latest();
    };
    const undone = async (id: string) =>
      (await store.changes(null, 200)).batches.find((b) => b.id === id)?.undoneBy !== undefined;
    return { store, latest, rename, undone };
  };

  it("leaves the skipped change and its undo as they were on a redo", async () => {
    const t = await two();
    const changes = [await t.rename(0, "A2"), await t.rename(1, "B2")];
    const undos: string[] = [];
    for (const id of changes) {
      await t.store.undoChange(id, false);
      undos.push(await t.latest());
    }
    const edit = await t.rename(1, "B3");
    expect((await t.store.undoGroup(undos)).kind).toBe("done");
    expect(await t.undone(changes[0] as string)).toBe(false);
    expect(await t.undone(changes[1] as string)).toBe(true);
    expect(await t.undone(undos[1] as string)).toBe(false);
    await t.store.undoChange(edit, false);
    expect((await t.store.undoGroup([undos[1] as string])).kind).toBe("done");
    expect(await t.undone(changes[1] as string)).toBe(false);
  });

  it("still marks a change that the group nets to nothing", async () => {
    const t = await two();
    const changes = [await t.rename(0, "A2"), await t.rename(0, "A"), await t.rename(1, "B2")];
    expect((await t.store.undoGroup(changes)).kind).toBe("done");
    for (const id of changes) expect(await t.undone(id)).toBe(true);
  });
});
