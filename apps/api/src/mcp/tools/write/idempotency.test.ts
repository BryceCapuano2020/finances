import { describe, expect, it } from "vitest";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { testContext } from "../../../../test/mcp.ts";
import type { Outcome, PlaidPort, WriteResult } from "../../contract.ts";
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

const signal = () => {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

// Both calls find no stored result, then the `slow` one reads the ledger only after the other
// call has committed. `replyPending` also keeps the committing call from saving its result until
// the slow call has looked for it (or has returned without looking).
const overtake = async (
  f: WriteFixture,
  name: string,
  body: Record<string, unknown>,
  { slow, replyPending }: { slow: 0 | 1; replyPending: boolean },
) => {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new Error("no tool");
  const { ctx, context } = testContext({ db: f.db, now: NOW });
  const bothLooked = signal();
  const committed = signal();
  const slowLooked = signal();
  let arrived = 0;
  const calls = ([0, 1] as const).map((i) => {
    const real = limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h");
    let looks = 0;
    const limits = {
      ...real,
      replay: async (key: string) => {
        const prior = await real.replay(key);
        if (++looks > 1) {
          if (i === slow) slowLooked.resolve();
          return prior;
        }
        if (++arrived === 2) bothLooked.resolve();
        await bothLooked.promise;
        if (i === slow) await committed.promise;
        return prior;
      },
      remember: async (...saved: Parameters<typeof real.remember>) => {
        if (i !== slow) {
          committed.resolve();
          if (replyPending) await slowLooked.promise;
        }
        return real.remember(...saved);
      },
    };
    const result = runTool(tool, body, context, limits) as Promise<Outcome<WriteResult>>;
    return i === slow ? result.finally(() => slowLooked.resolve()) : result;
  });
  const [a, b] = await Promise.all(calls);
  const stored = await limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h").replay("k1");
  return { a: value(a as Outcome<WriteResult>), b: value(b as Outcome<WriteResult>), stored };
};

const orderings = [
  { slow: 0, replyPending: false },
  { slow: 1, replyPending: false },
  { slow: 0, replyPending: true },
  { slow: 1, replyPending: true },
] as const;

describe.each(orderings)("concurrent calls with one key, $slow slower ($replyPending)", (order) => {
  it.each([
    ["update_transactions", args("one")],
    ["delete_transactions", { ids: ["t1"], idempotency_key: "k1" }],
  ])("%s returns one stored result to both", async (name, body) => {
    const f = await writeFixture();
    const { a, b, stored } = await overtake(f, name, body, order);
    const batches = await f.batches();
    expect(batches.length).toBe(1);
    expect(a).toMatchObject({ change_id: batches[0]?.id, rows_changed: 1 });
    expect(a.rows.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    expect(stored?.result).toEqual(a);
    const used = await f.db.prepare("SELECT rows FROM mcp_usage WHERE bucket LIKE 'd:%'").first();
    expect(used).toEqual({ rows: 1 });
  });
});

it("never replaces a stored result", async () => {
  const f = await writeFixture();
  const { ctx } = testContext({ db: f.db, now: NOW });
  const limits = limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h");
  await limits.remember("k1", "h1", { change_id: null, summary: "first" }, null);
  await limits.remember("k1", "h1", { change_id: null, summary: "second" }, null);
  expect((await limits.replay("k1"))?.result).toEqual({ change_id: null, summary: "first" });
});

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

it("never saves a joined sync reply over the syncing call's result", async () => {
  const f = await writeFixture();
  const tool = TOOLS.find((t) => t.name === "sync_now");
  if (!tool) throw new Error("no tool");
  const started = signal();
  const finish = signal();
  let syncs = 0;
  const plaid = {
    connections: async () => ({ ok: true, value: [] }),
    sync: async () => {
      if (++syncs > 1) return { ok: true, value: { status: "running" } };
      started.resolve();
      await finish.promise;
      const runs = [{ run_id: "run-1", connection_id: "bank-1", counts: { transactions: 3 } }];
      return { ok: true, value: { status: "done", ok: true, error: null, runs } };
    },
  } as unknown as PlaidPort;
  const { ctx, context } = testContext({ db: f.db, now: NOW, plaid: () => plaid });
  const sync = () =>
    runTool(
      tool,
      { idempotency_key: "k1" },
      context,
      limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h"),
    ) as Promise<Outcome<WriteResult>>;
  const first = sync();
  await started.promise;
  expect(value(await sync()).summary).toContain("already running");
  finish.resolve();
  const synced = value(await first);
  expect(synced.summary).toBe("Synced 1 run, 3 transactions changed");
  expect(value(await sync())).toEqual(synced);
});

const countingReplays = (f: WriteFixture) => {
  const { ctx, context } = testContext({ db: f.db, now: NOW });
  const tool = TOOLS.find((t) => t.name === "update_transactions");
  if (!tool) throw new Error("no tool");
  const real = limitStore(f.db, ctx.connection.id, NOW, "UTC", () => "h");
  const seen = { replays: 0 };
  const limits = {
    ...real,
    replay: (key: string) => {
      seen.replays++;
      return real.replay(key);
    },
  };
  return { seen, run: () => runTool(tool, args("one"), context, limits) };
};

it("does not wait for its own placeholder when the write commits and then throws", async () => {
  const f = await writeFixture();
  const batch = f.db.batch.bind(f.db);
  f.db.batch = async (statements) => {
    await batch(statements);
    throw new Error("reply lost");
  };
  const { seen, run } = countingReplays(f);
  expect(await run()).toMatchObject({ ok: true, value: { rows_changed: 1 } });
  // The first lookup, the one after the error and the final one. Polling would add 20.
  expect(seen.replays).toBe(3);
});

it("does not wait for an old placeholder that no call will fill", async () => {
  const f = await writeFixture();
  await expect(withLostReply(f, args("one"))).rejects.toThrow("connection lost");
  await f.db
    .prepare("UPDATE mcp_idempotency SET created_at = ?")
    .bind(new Date(Date.now() - 60_000).toISOString())
    .run();
  const { seen, run } = countingReplays(f);
  expect(await run()).toMatchObject({ ok: true, value: { rows_changed: 1 } });
  expect(seen.replays).toBe(1);
});
