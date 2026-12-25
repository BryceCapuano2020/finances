import { expect, it, vi } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { ERASE_LOCK, firstSeen, isLocked, tryLock, unlessErasing, unlock } from "./locks.ts";

const T0 = new Date("2030-11-10T12:00:00Z");
const after = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);

it("allows one holder until release or expiry", async () => {
  const db = testD1();
  expect(await tryLock(db, T0)).toBe(true);
  expect(await tryLock(db, after(1))).toBe(false);
  await unlock(db);
  expect(await tryLock(db, after(1))).toBe(true);
  expect(await tryLock(db, after(5))).toBe(false);
  expect(await tryLock(db, after(12))).toBe(true);
});

it("treats a repeated body hash inside five minutes as a replay", async () => {
  const db = testD1();
  expect(await firstSeen(db, "hash", T0)).toBe(true);
  expect(await firstSeen(db, "hash", after(4))).toBe(false);
  expect(await firstSeen(db, "other", after(4))).toBe(true);
  expect(await firstSeen(db, "hash", after(6))).toBe(true);
});

it("runs a background write, and marks it as running while it does", async () => {
  const db = testD1();
  const seen: number[] = [];
  const answer = await unlessErasing(db, T0, async () => {
    const running = await db.prepare("SELECT 1 FROM plaid_locks WHERE name LIKE 'run:%'").all();
    seen.push(running.results.length);
    return "wrote";
  });
  expect(answer).toBe("wrote");
  expect(seen).toEqual([1]);
  expect((await db.prepare("SELECT * FROM plaid_locks").all()).results).toEqual([]);
});

it("skips a background write while everything is being deleted", async () => {
  const db = testD1();
  await tryLock(db, T0, ERASE_LOCK);
  const write = vi.fn(async () => "wrote");
  expect(await unlessErasing(db, T0, write)).toBeNull();
  expect(write).not.toHaveBeenCalled();
  expect(await isLocked(db, T0, ERASE_LOCK)).toBe(true);
});
