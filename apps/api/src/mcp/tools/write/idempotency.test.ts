import { describe, expect, it } from "vitest";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { testContext } from "../../../../test/mcp.ts";
import type { Outcome, WriteResult } from "../../contract.ts";
import { limitStore } from "../../limits.ts";
import { TOOLS } from "../../registry.ts";
import { runTool } from "../../run.ts";

const NOW = new Date("2030-02-01T12:00:00Z");
const args = (note: string, key = "k1") => ({
  ids: ["t1"],
  set: { notes: note },
  idempotency_key: key,
});

const count = async (f: WriteFixture, table: string) =>
  (await f.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n;

const value = (o: Outcome<WriteResult>) => {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o.value;
};

const withLostReply = (f: WriteFixture, body: Record<string, unknown>) => {
  const { ctx, context } = testContext({ db: f.db, now: NOW });
  const tool = TOOLS.find((t) => t.name === "update_transactions");
  if (!tool) throw new Error("no tool");
  const real = limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h");
  const lost = {
    ...real,
    remember: async () => {
      throw new Error("connection lost");
    },
  };
  return runTool(tool, body, context, lost);
};

const withBrokenUsage = (f: WriteFixture, body: Record<string, unknown>) => {
  const { ctx, context } = testContext({ db: f.db, now: NOW });
  const tool = TOOLS.find((t) => t.name === "update_transactions");
  if (!tool) throw new Error("no tool");
  const broken = new Proxy(f.db, {
    get(target, prop) {
      if (prop === "prepare")
        return (sql: string) => {
          const statement = target.prepare(sql);
          if (!sql.includes("INSERT INTO mcp_usage")) return statement;
          return {
            bind: (...values: unknown[]) => {
              if (String(values[1]).startsWith("d:")) throw new Error("usage down");
              return statement.bind(...values);
            },
          };
        };
      const v = Reflect.get(target, prop);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
  return runTool(
    tool,
    body,
    context,
    limitStore(broken, ctx.connection.id, NOW, "UTC", () => "h"),
  );
};

const race = async (
  f: WriteFixture,
  bodies: [Record<string, unknown>, Record<string, unknown>],
): Promise<[Outcome<WriteResult>, Outcome<WriteResult>]> => {
  const tool = TOOLS.find((t) => t.name === "update_transactions");
  if (!tool) throw new Error("no tool");
  let arrived = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { ctx, context } = testContext({ db: f.db, now: NOW });
  const results = await Promise.all(
    bodies.map((body) => {
      const real = limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h");
      const gated = {
        ...real,
        replay: async (key: string) => {
          const prior = await real.replay(key);
          if (++arrived === bodies.length) release();
          await gate;
          return prior;
        },
      };
      return runTool(tool, body, context, gated) as Promise<Outcome<WriteResult>>;
    }),
  );
  return [results[0] as Outcome<WriteResult>, results[1] as Outcome<WriteResult>];
};

describe("idempotency keys on logged writes", () => {
  it("applies two concurrent writes with one key once and returns one result", async () => {
    const f = await writeFixture();
    const [a, b] = await race(f, [args("one"), args("one")]);
    expect(value(a)).toEqual(value(b));
    expect((await f.batches()).length).toBe(1);
    expect(await count(f, "mcp_idempotency")).toBe(1);
    expect(value(a).daily_rows_left).toBe(4999);
    const used = await f.db.prepare("SELECT rows FROM mcp_usage WHERE bucket LIKE 'd:%'").first();
    expect(used).toEqual({ rows: 1 });
  });

  it("refuses a concurrent duplicate with other arguments and writes nothing for it", async () => {
    const f = await writeFixture();
    const [a, b] = await race(f, [args("one"), args("two")]);
    const codes = [a, b].map((o) => (o.ok ? "ok" : o.error.code)).sort();
    expect(codes).toEqual(["idempotency_conflict", "ok"]);
    expect((await f.batches()).length).toBe(1);
    expect(await count(f, "mcp_idempotency")).toBe(1);
  });

  it("returns the first result for a retry after the first call committed", async () => {
    const f = await writeFixture();
    const first = value(await f.call("update_transactions", args("one")));
    const again = value(await f.call("update_transactions", args("one")));
    expect(again).toEqual(first);
    expect((await f.batches()).length).toBe(1);
  });

  it("returns the first change after a reply is lost before the result is saved", async () => {
    const f = await writeFixture();
    await expect(withLostReply(f, args("one"))).rejects.toThrow("connection lost");
    const retry = value(await f.call("update_transactions", args("one")));
    const batches = await f.batches();
    expect(batches.length).toBe(1);
    expect(retry).toMatchObject({ change_id: batches[0]?.id, dry_run: false, rows_changed: 1 });
  });

  it("counts the rows once when saving usage fails after the write and the call is retried", async () => {
    const f = await writeFixture();
    await withBrokenUsage(f, args("one")).catch(() => undefined);
    value(await f.call("update_transactions", args("one")));
    const again = value(await f.call("update_transactions", args("one")));
    const used = await f.db.prepare("SELECT rows FROM mcp_usage WHERE bucket LIKE 'd:%'").first();
    expect(used).toEqual({ rows: 1 });
    expect(again.daily_rows_left).toBe(4999);
    expect((await f.batches()).length).toBe(1);
  });

  it("counts the rows of a write without a key when saving usage fails after it", async () => {
    const f = await writeFixture();
    const { idempotency_key: _, ...body } = args("one");
    await withBrokenUsage(f, body).catch(() => undefined);
    expect((await f.batches()).length).toBe(1);
    const used = await f.db.prepare("SELECT rows FROM mcp_usage WHERE bucket LIKE 'd:%'").first();
    expect(used).toEqual({ rows: 1 });
  });

  it("refuses the same key with different arguments", async () => {
    const f = await writeFixture();
    value(await f.call("update_transactions", args("one")));
    const other = await f.call("update_transactions", args("two"));
    expect(other).toMatchObject({ ok: false, error: { code: "idempotency_conflict" } });
    expect((await f.batches()).length).toBe(1);
  });

  it("keeps the key free when the write fails", async () => {
    const f = await writeFixture();
    const batch = f.db.batch.bind(f.db);
    f.db.batch = async () => {
      throw new Error("d1 down");
    };
    await expect(f.call("update_transactions", args("one"))).rejects.toThrow("d1 down");
    f.db.batch = batch;
    expect(await count(f, "mcp_idempotency")).toBe(0);
    expect(await f.call("update_transactions", args("two"))).toMatchObject({ ok: true });
    expect((await f.batches()).length).toBe(1);
  });
});
