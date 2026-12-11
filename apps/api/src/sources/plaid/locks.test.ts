import { expect, it } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import { firstSeen, tryLock, unlock } from "./locks.ts";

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
