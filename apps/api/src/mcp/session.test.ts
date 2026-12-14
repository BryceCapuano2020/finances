import { beforeEach, expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { resolveSession } from "./session.ts";

let db: D1Database;
let n = 0;
const at = (minutes: number) => new Date(Date.UTC(2026, 2, 15, 12, minutes));
const session = (minutes: number, mcp: string | null = null, write = true, conn = "c1") =>
  resolveSession(db, conn, mcp, at(minutes), () => `s${++n}`, write);

beforeEach(() => {
  db = testD1();
  n = 0;
});

it("groups writes no more than 30 minutes apart", async () => {
  const first = await session(0);
  expect(await session(20)).toBe(first);
  expect(await session(50)).toBe(first);
  expect(await session(81)).not.toBe(first);
});

it("keeps connections apart", async () => {
  expect(await session(0, null, true, "c1")).not.toBe(await session(1, null, true, "c2"));
});

it("uses the MCP session id when the client sends one", async () => {
  const a = await session(0, "m1");
  expect(await session(120, "m1")).toBe(a);
  expect(await session(121, "m2")).not.toBe(a);
  expect(await session(122)).not.toBe(a);
});

it("lets reads see the open session without opening or extending one", async () => {
  const read = await session(0, null, false);
  const first = await session(1);
  expect(read).not.toBe(first);
  expect(await session(30, null, false)).toBe(first);
  expect(await session(32)).not.toBe(first);
});
