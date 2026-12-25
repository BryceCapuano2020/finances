import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { testKV } from "../../test/kv.ts";
import { pruneMcp } from "./prune.ts";

const NOW = new Date("2026-03-04T12:00:00Z");

const store = async () => {
  const kv = testKV();
  for (const key of ["grant:u:g", "token:u:g:t", "client:c"]) await kv.put(key, "{}");
  const names = async () => (await kv.list()).keys.map((k) => k.name);
  return { kv, names };
};

it("clears grants and tokens left behind once no connection exists, and keeps clients", async () => {
  const { kv, names } = await store();
  await pruneMcp(testD1(), kv, NOW);
  expect(await names()).toEqual(["client:c"]);
});

it("leaves the store alone while a connection exists", async () => {
  const db = testD1();
  await db.exec(`INSERT INTO mcp_connections (id, client_id, client_name, user_id, scopes,
    created_at, last_used_at) VALUES ('c', 'c', 'c', 'u', '', '2026-01-01', '2026-01-01')`);
  const { kv, names } = await store();
  await pruneMcp(db, kv, NOW);
  expect(await names()).toHaveLength(3);
});
