import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import { makeTransaction } from "../../test/builders.ts";
import { type Grant, SOME, writeFixture } from "../../test/mcp/write-fixture.ts";
import { testContext } from "../../test/mcp.ts";
import { call } from "../../test/mcp-read.ts";
import type { Env } from "../env.ts";
import { buildApp } from "../index.ts";
import { listChanges } from "./tools/read/changes.ts";

const NOW = new Date("2030-02-01T12:00:00Z");

const setup = async () => {
  const f = await writeFixture();
  const ids = Array.from({ length: 60 }, (_, i) => `m${i}`);
  await f.ledger.upsertTransactions(
    ids.map((id) => makeTransaction({ id, date: "2030-01-05", categoryId: "c1" })),
  );
  await f.call("update_transactions", { ids, set: { category: "c2" } });
  await f.call("update_transactions", { ids: ["t1"], set: { notes: "seen" } });
  const screen = async (query: string) => {
    const env = { DB: f.db } as unknown as Env;
    const res = await buildApp(env, () => ({ verify: async () => true })).request(
      `/api/changes?${query}`,
      { headers: { "cf-access-jwt-assertion": "t" } },
      env,
    );
    return (await res.json()) as { batches: { id: string; rows: unknown[] }[] };
  };
  const tool = async (args: object, grant: Grant = {}) => {
    const { ctx } = testContext({ db: f.db, now: NOW, ...grant });
    return (await call(listChanges, args, ctx)).data as any;
  };
  return { f, screen, tool };
};

describe("change history", () => {
  it("narrows to one object, as the object's page does", async () => {
    const { screen, tool } = await setup();
    const { batches } = await screen("object=transaction&id=t1");
    expect(batches).toHaveLength(1);
    const out = await tool({ object: "transaction", object_id: "t1" });
    expect(out.rows.map((c: { change_id: string }) => c.change_id)).toEqual(
      batches.map((b) => b.id),
    );
  });

  it("reaches every row of a large change", async () => {
    const { screen, tool } = await setup();
    const { batches } = await screen("tool=update_transactions");
    const big = batches.at(-1);
    const args = { tool: "update_transactions", response_format: "detailed" };
    const at = async (row_offset: number) =>
      (await tool({ ...args, row_offset })).rows.find(
        (c: { change_id: string }) => c.change_id === big?.id,
      );
    const [first, rest] = [await at(0), await at(50)];
    expect(first.more_rows).toBe(true);
    expect(rest.more_rows).toBeUndefined();
    const ids = [...first.rows, ...rest.rows].map((r: { entity_id: string }) => r.entity_id);
    expect(new Set(ids).size).toBe(60);
  });

  it("does not summarize rows a limited connection cannot see", async () => {
    const { f, tool } = await setup();
    await f.call("update_transactions", { ids: ["t1", "t3"], set: { category: "c2" } });
    const out = await tool({ object: "transaction", object_id: "t1" }, SOME);
    expect(out.rows.length).toBeGreaterThan(0);
    expect(JSON.stringify(out)).not.toContain("2 transactions");
  });

  it("asks for both halves of an object", async () => {
    const { tool } = await setup();
    for (const args of [{ object: "transaction" }, { object_id: "t1" }])
      expect(JSON.stringify(await tool(args))).toContain("both object and object_id");
  });
});
