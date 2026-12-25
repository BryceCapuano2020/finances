import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { ERASE_LOCK, tryLock } from "../../sources/plaid/locks.ts";
import { guardedD1 } from "./guarded.ts";

const setup = () => {
  const raw = testD1();
  const tags = async () => (await raw.prepare("SELECT id FROM tags ORDER BY id").all()).results;
  const erase = () => tryLock(raw, new Date(), ERASE_LOCK);
  return { raw, db: guardedD1(raw), tags, erase };
};

const insert = (db: D1Database, id: string) =>
  db.prepare("INSERT INTO tags (id, name) VALUES (?, ?)").bind(id, id);

it("answers each statement of a write batch in the order sent", async () => {
  const { db } = setup();
  const [first, second] = await db.batch<{ id: string }>([
    insert(db, "a"),
    db.prepare("SELECT id FROM tags"),
  ]);
  expect(first?.meta.changes).toBe(1);
  expect(second?.results).toEqual([{ id: "a" }]);
  const back = db.prepare("INSERT INTO tags (id, name) VALUES ('b', 'b') RETURNING id");
  expect(await back.first("id")).toBe("b");
});

it("refuses every shape of write while a delete runs, and leaves nothing", async () => {
  const { db, tags, erase } = setup();
  await erase();
  for (const write of [
    () => insert(db, "a").run(),
    () => insert(db, "b").all(),
    () => db.prepare("INSERT INTO tags (id, name) VALUES ('c', 'c') RETURNING id").first(),
    () => db.batch([insert(db, "d")]),
  ])
    await expect(write()).rejects.toThrow("A delete is running");
  expect(await tags()).toEqual([]);
});

it("lands nothing of an edit that started before the delete took its lock", async () => {
  const { db, tags, erase } = setup();
  const edit = [insert(db, "a"), insert(db, "b")];
  await erase();
  await expect(db.batch(edit)).rejects.toThrow("A delete is running");
  expect(await tags()).toEqual([]);
});

it("lets reads and the locks themselves through", async () => {
  const { db, erase } = setup();
  await erase();
  expect((await db.prepare("SELECT id FROM tags").all()).results).toEqual([]);
  expect(await tryLock(db, new Date(), "sync")).toBe(true);
});

it("lets writes through once a lock has lapsed", async () => {
  const { raw, db, tags } = setup();
  await tryLock(raw, new Date("2020-01-01T00:00:00Z"), ERASE_LOCK);
  await insert(db, "a").run();
  expect(await tags()).toEqual([{ id: "a" }]);
});

it("passes on any other failure as it was", async () => {
  const { db } = setup();
  await insert(db, "a").run();
  await expect(insert(db, "a").run()).rejects.toThrow("UNIQUE");
});

it("refuses a request that began before the last delete, and lets a later one write", async () => {
  const { raw, tags } = setup();
  await tryLock(raw, new Date("2026-05-01T12:00:00Z"), "erase-done", 0);
  const early = guardedD1(raw, new Date("2026-05-01T11:59:59Z"));
  await expect(insert(early, "a").run()).rejects.toThrow("A delete is running");
  expect(await tags()).toEqual([]);
  await insert(guardedD1(raw, new Date("2026-05-01T12:00:01Z")), "b").run();
  expect(await tags()).toEqual([{ id: "b" }]);
});
