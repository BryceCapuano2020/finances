import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { connectionsStore } from "../mcp/auth/connections-store.ts";
import { ERASE_LOCK, isLocked, tryLock, unlessErasing } from "../sources/plaid/locks.ts";
import { attemptAllowed, eraseData, erasePreview } from "./erase.ts";
import { REGISTRY } from "./registry.ts";

const SEED = readFileSync(
  join(import.meta.dirname, "..", "..", "scripts", "restore-drill-seed.sql"),
  "utf8",
);
const NOW = new Date("2026-03-04T12:00:00Z");

const household = async () => {
  const db = testD1();
  await db.exec(SEED);
  await db.exec("UPDATE mcp_connections SET revoked_at = NULL; DELETE FROM plaid_locks");
  return db;
};

const bank = (db: D1Database, id: string, name: string) =>
  db
    .prepare(
      `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at)
       VALUES (?, ?, 'x', '2026-02-01', '2026-02-01')`,
    )
    .bind(id, name)
    .run();

const oauthKv = (...keys: string[]) => {
  const live = new Set(keys);
  const kv = {
    list: vi.fn(async () => ({
      keys: [...live].slice(0, 2).map((name) => ({ name })),
      list_complete: live.size <= 2,
      cursor: "next",
    })),
    delete: vi.fn(async (key: string) => void live.delete(key)),
  };
  return { live, kv: kv as unknown as KVNamespace };
};

const erase = (
  db: D1Database,
  {
    refuse = [] as string[],
    leaveLinked = [] as string[],
    oauth = oauthKv("grant:u:g1", "token:u:g1:t", "client:c"),
    unlinked = [] as string[],
  } = {},
) =>
  eraseData(
    {
      db,
      now: () => NOW,
      kv: oauth.kv,
      unlink: async (itemId) => {
        if (refuse.includes(itemId)) throw new Error("INSTITUTION_DOWN");
        unlinked.push(itemId);
      },
    },
    leaveLinked,
  );

const rowsOf = async (db: D1Database) => {
  const out: Record<string, unknown[]> = {};
  for (const { name } of REGISTRY.filter((t) => !("kept" in t)))
    out[name] = (await db.prepare(`SELECT * FROM "${name}"`).all()).results;
  return out;
};

const count = async (db: D1Database, table: string) =>
  (await db.prepare(`SELECT COUNT(*) AS n FROM "${table}"`).first<{ n: number }>())?.n;

const unfinished = async (db: D1Database) => (await erasePreview(db, NOW)).unfinished;

describe("deleting everything", () => {
  it("leaves every table as a fresh database has it, except the two it keeps", async () => {
    const db = await household();
    expect((await erase(db)).status).toBe("done");
    expect(await rowsOf(db)).toEqual(await rowsOf(testD1()));
    expect(await count(db, "prices")).toBeGreaterThan(0);
    expect(await unfinished(db)).toBe(false);
    expect(await isLocked(db, NOW)).toBe(false);
    expect(await isLocked(db, NOW, ERASE_LOCK)).toBe(false);
  });

  it("unlinks every bank and empties the assistant sign-in store, page by page", async () => {
    const db = await household();
    await bank(db, "second", "Second Bank");
    const unlinked: string[] = [];
    const oauth = oauthKv("grant:u:g1", "token:u:g1:t", "client:c");
    await erase(db, { unlinked, oauth });
    expect(unlinked.sort()).toEqual(["drill-item", "second"]);
    expect([...oauth.live]).toEqual([]);
  });

  it("deletes nothing while one bank refuses, names it, and finishes on a retry", async () => {
    const db = await household();
    await bank(db, "second", "Second Bank");
    const before = await count(db, "transactions");
    const oauth = oauthKv("grant:u:g1");
    expect(await erase(db, { refuse: ["second"], oauth })).toEqual({
      status: "refused",
      banks: [{ itemId: "second", name: "Second Bank" }],
      unlinked: ["Drill Bank"],
    });
    expect(await count(db, "transactions")).toBe(before);
    expect([...oauth.live]).toEqual(["grant:u:g1"]);
    expect(await unfinished(db)).toBe(true);
    expect(await isLocked(db, NOW, ERASE_LOCK)).toBe(false);
    expect((await erase(db, { oauth })).status).toBe("done");
    expect(await unfinished(db)).toBe(false);
  });

  it("is not half done when the only bank refuses", async () => {
    const db = await household();
    await erase(db, { refuse: ["drill-item"] });
    expect(await unfinished(db)).toBe(false);
  });

  it("goes on past a bank the person chose to leave linked, and says so", async () => {
    const db = await household();
    await bank(db, "second", "Second Bank");
    expect(await erase(db, { refuse: ["second"], leaveLinked: ["second"] })).toEqual({
      status: "done",
      leftLinked: ["Second Bank"],
    });
    expect(await count(db, "plaid_items")).toBe(0);
  });

  it("still stops for a bank that was not the one left linked", async () => {
    const db = await household();
    await bank(db, "second", "Second Bank");
    const answer = await erase(db, { refuse: ["second", "drill-item"], leaveLinked: ["second"] });
    expect(answer).toMatchObject({ status: "refused", banks: [{ itemId: "drill-item" }] });
  });

  it("refuses a sixth try inside ten minutes", async () => {
    const db = testD1();
    for (let i = 0; i < 5; i++) expect(await attemptAllowed(db, NOW)).toBeTruthy();
    expect(await attemptAllowed(db, NOW)).toBeNull();
    expect(await attemptAllowed(db, new Date("2026-03-04T12:11:00Z"))).toBeTruthy();
  });

  it.each(["sync", "link:drill-item", "run:other"])("waits while %s is running", async (lock) => {
    const db = await household();
    await tryLock(db, NOW, lock);
    const unlinked: string[] = [];
    expect(await erase(db, { unlinked })).toEqual({ status: "busy" });
    expect(unlinked).toEqual([]);
    expect(await unfinished(db)).toBe(false);
  });

  it("keeps syncs out until a delete that stopped half way is finished", async () => {
    const db = await household();
    const batch = db.batch.bind(db);
    let batches = 0;
    db.batch = (async (statements: D1PreparedStatement[]) => {
      const rowsGoing = await db
        .prepare("SELECT 1 FROM plaid_locks WHERE name = 'erase' AND expires_at > '2100'")
        .first();
      if (rowsGoing && ++batches === 2) throw new Error("D1 went away");
      return batch(statements);
    }) as D1Database["batch"];
    await expect(erase(db)).rejects.toThrow("D1 went away");
    expect(await unfinished(db)).toBe(true);
    const sync = vi.fn(async () => "synced");
    expect(await unlessErasing(db, NOW, sync)).toBeNull();
    expect(sync).not.toHaveBeenCalled();
    db.batch = batch as D1Database["batch"];
    expect((await erase(db)).status).toBe("done");
    expect(await rowsOf(db)).toEqual(await rowsOf(testD1()));
    expect(await unlessErasing(db, NOW, sync)).toBe("synced");
  });

  it("holds off writes, syncs and new banks from before the first bank is unlinked", async () => {
    const db = await household();
    const seen: unknown[] = [];
    await eraseData(
      {
        db,
        now: () => NOW,
        kv: oauthKv().kv,
        unlink: async () => {
          seen.push(
            await isLocked(db, NOW, ERASE_LOCK),
            await unlessErasing(db, NOW, async () => 1),
          );
        },
      },
      [],
    );
    expect(seen).toEqual([true, null]);
  });

  it("clears a row that a read wrote back while the rows were going", async () => {
    const db = await household();
    const batch = db.batch.bind(db);
    let batches = 0;
    db.batch = (async (statements: D1PreparedStatement[]) => {
      const done = await batch(statements);
      if (++batches === 1) await db.exec("INSERT INTO saved_filters VALUES ('late', 'Late', '{}')");
      return done;
    }) as D1Database["batch"];
    await erase(db);
    expect(await count(db, "saved_filters")).toBe(0);
  });

  it("names the banks it did unlink when another refuses", async () => {
    const db = await household();
    await bank(db, "second", "Second Bank");
    expect(await erase(db, { refuse: ["second"] })).toMatchObject({ unlinked: ["Drill Bank"] });
  });

  it("deletes more rows than one batch takes", async () => {
    const db = await household();
    await db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 12001)
      INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed)
      SELECT 'many-' || i, 'drill-a1', '2026-01-01', -1, 'Shop', 'SHOP', '', 0, 0 FROM n`);
    await erase(db);
    expect(await count(db, "transactions")).toBe(0);
    expect(await count(db, "accounts")).toBe(0);
  });

  it("works on a database that holds nothing, twice", async () => {
    const db = testD1();
    expect((await erase(db)).status).toBe("done");
    expect((await erase(db)).status).toBe("done");
    expect(await rowsOf(db)).toEqual(await rowsOf(testD1()));
  });

  it("waits for a sync marked nineteen minutes ago and not one marked twenty-one ago", async () => {
    const db = await household();
    const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
    await tryLock(db, ago(19), "run:slow", 20);
    expect(await erase(db)).toEqual({ status: "busy" });
    await db.exec("DELETE FROM plaid_locks");
    await tryLock(db, ago(21), "run:dead", 20);
    expect((await erase(db)).status).toBe("done");
  });

  it("lets syncs back in by itself if it dies while unlinking", async () => {
    const db = await household();
    const until: string[] = [];
    await eraseData(
      {
        db,
        now: () => NOW,
        kv: oauthKv().kv,
        unlink: async () => {
          const lock = await db
            .prepare("SELECT expires_at AS until FROM plaid_locks WHERE name = 'erase'")
            .first<{ until: string }>();
          until.push(lock?.until ?? "");
        },
      },
      [],
    );
    expect(until).toEqual([new Date(NOW.getTime() + 20 * 60_000).toISOString()]);
  });

  it("lets syncs back in when it fails before any row is deleted", async () => {
    const db = await household();
    const kv = {
      list: async () => Promise.reject(new Error("KV went away")),
    } as unknown as KVNamespace;
    await expect(erase(db, { oauth: { live: new Set(), kv } })).rejects.toThrow("KV");
    expect(await isLocked(db, NOW, ERASE_LOCK)).toBe(false);
    expect(await unfinished(db)).toBe(true);
  });

  it("is not done while a writer keeps putting rows back", async () => {
    const db = await household();
    const batch = db.batch.bind(db);
    let n = 0;
    db.batch = (async (statements: D1PreparedStatement[]) => {
      const done = await batch(statements);
      await db.exec(`INSERT INTO saved_filters VALUES ('late${++n}', 'Late ${n}', '{}')`);
      return done;
    }) as D1Database["batch"];
    expect(await erase(db)).toEqual({ status: "unfinished" });
    expect(await isLocked(db, NOW, ERASE_LOCK)).toBe(true);
    expect(await unfinished(db)).toBe(true);
    db.batch = batch as D1Database["batch"];
    expect((await erase(db)).status).toBe("done");
    expect(await count(db, "saved_filters")).toBe(0);
  });

  it("leaves the migration counter alone", async () => {
    const db = await household();
    await db.exec("INSERT INTO sqlite_sequence (name, seq) VALUES ('d1_migrations', 63)");
    expect((await erase(db)).status).toBe("done");
    const { results } = await db.prepare("SELECT name, seq FROM sqlite_sequence").all();
    expect(results).toEqual([{ name: "d1_migrations", seq: 63 }]);
  });

  const ago = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);
  const lockNames = async (db: D1Database) =>
    (await db.prepare("SELECT name FROM plaid_locks").all<{ name: string }>()).results.map(
      (r) => r.name,
    );

  it("empties a grant that reached the sign-in store while the rows were going", async () => {
    const db = await household();
    const oauth = oauthKv("grant:u:g1");
    const batch = db.batch.bind(db);
    db.batch = (async (statements: D1PreparedStatement[]) => {
      oauth.live.add("grant:u:late");
      db.batch = batch as D1Database["batch"];
      return batch(statements);
    }) as D1Database["batch"];
    expect((await erase(db, { oauth })).status).toBe("done");
    expect([...oauth.live]).toEqual([]);
  });

  it("is done once the rows are gone, though the store still lists keys", async () => {
    const db = await household();
    const oauth = oauthKv("grant:u:stale");
    vi.mocked(oauth.kv.delete).mockImplementation(async () => undefined);
    expect((await erase(db, { oauth })).status).toBe("done");
    expect(await unfinished(db)).toBe(false);
  });

  const givenUp = async (
    db: D1Database,
    stallAt: "unlink" | "rows",
    meanwhile: () => Promise<unknown>,
  ) => {
    const batch = db.batch.bind(db);
    const unlinked: string[] = [];
    const takeOver = async () => {
      db.batch = batch as D1Database["batch"];
      await db
        .prepare("UPDATE plaid_locks SET expires_at = ? WHERE name LIKE 'erase-alive:%'")
        .bind(ago(1).toISOString())
        .run();
      expect((await erase(db)).status).toBe("done");
      await meanwhile();
    };
    if (stallAt === "rows")
      db.batch = (async (statements: D1PreparedStatement[]) => {
        const rowsGoing = await db
          .prepare("SELECT 1 FROM plaid_locks WHERE name = 'erase' AND expires_at > '2100'")
          .first();
        if (rowsGoing) await takeOver();
        return batch(statements);
      }) as D1Database["batch"];
    return eraseData(
      {
        db,
        now: () => NOW,
        kv: oauthKv().kv,
        unlink: async (itemId) => {
          unlinked.push(itemId);
          if (stallAt === "unlink" && unlinked.length === 1) await takeOver();
        },
      },
      [],
    ).then((result) => ({ result, unlinked }));
  };

  const addSince = (db: D1Database) => async () => {
    await db.prepare("INSERT INTO tags (id, name) VALUES ('since', 'since')").run();
    await bank(db, "new-bank", "New Bank");
  };

  it("takes nothing added since, when a delete given up wakes among the rows", async () => {
    const db = await household();
    const { result } = await givenUp(db, "rows", addSince(db));
    expect(result).toEqual({ status: "busy" });
    expect(await count(db, "tags")).toBe(1);
    expect(await count(db, "plaid_items")).toBe(1);
    expect(await unfinished(db)).toBe(false);
  });

  it("unlinks nothing more, when a delete given up wakes among the banks", async () => {
    const db = await household();
    await bank(db, "item-a", "First Bank");
    await bank(db, "item-b", "Second Bank");
    const before = await count(db, "plaid_items");
    const { result, unlinked } = await givenUp(db, "unlink", addSince(db));
    expect(before).toBeGreaterThan(1);
    expect(result).toEqual({ status: "busy" });
    expect(unlinked).toHaveLength(1);
    expect(await count(db, "tags")).toBe(1);
    expect(await unfinished(db)).toBe(false);
  });

  it("takes over from a delete that died, a minute after its last sign of life", async () => {
    const db = await household();
    await tryLock(db, ago(120), "erase-alive:dead", 1);
    await tryLock(db, ago(120), "sync", 20);
    await tryLock(db, ago(120), ERASE_LOCK, 20);
    expect((await erase(db)).status).toBe("done");
  });

  it("leaves a delete that is alive alone, however long it has run", async () => {
    vi.useFakeTimers({ now: NOW });
    const db = await household();
    let finish = () => {};
    const first = eraseData(
      {
        db,
        now: () => new Date(),
        kv: oauthKv().kv,
        unlink: () => new Promise<void>((done) => (finish = done)),
      },
      [],
    );
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    const second = await eraseData(
      { db, now: () => new Date(), kv: oauthKv().kv, unlink: async () => {} },
      [],
    );
    finish();
    await first;
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    expect(second).toEqual({ status: "busy" });
  });

  it("leaves no lock behind but its own, a lapsed bank link among them", async () => {
    const db = await household();
    await tryLock(db, ago(3600), "link:gone", 1);
    await tryLock(db, ago(3600), "run:dead", 1);
    await erase(db);
    expect((await lockNames(db)).filter((n) => !n.startsWith("erase"))).toEqual([]);
  });

  it("counts what will go", async () => {
    const db = await household();
    await connectionsStore(db).revoke("drill-mc", NOW.toISOString());
    const { figures } = await erasePreview(db, NOW);
    expect(figures.map((f) => [f.label, f.count])).toEqual([
      ["Transactions", await count(db, "transactions")],
      ["Accounts", await count(db, "accounts")],
      ["Banks", 1],
      ["Agents", 0],
    ]);
  });
});
