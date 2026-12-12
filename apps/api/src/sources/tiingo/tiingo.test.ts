import { expect, it, vi } from "vitest";
import { testD1 } from "../../../test/d1.ts";
import type { Env } from "../../env.ts";
import { prices, syncPrices } from "./index.ts";

const seedBalances = (db: D1Database) =>
  db
    .prepare(
      "INSERT INTO account_balances (account_id, date, balance_cents) VALUES ('a', '2030-10-01', 5)",
    )
    .run();

const fakeTiingo = (rows: unknown[] = [], status = 200) => {
  const seen: { url: URL; headers: Headers }[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    seen.push({ url: new URL(String(input)), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(rows), { status });
  };
  return { fetchFn, seen };
};

const env = (db: D1Database, key: string | null = "key-1") =>
  ({ DB: db, TIINGO_API_KEY: key ?? undefined }) as Env;

const days = [
  { date: "2030-10-01T00:00:00.000Z", close: 450.12, adjClose: 449 },
  { date: "2030-10-02T00:00:00.000Z", close: 451.5, adjClose: 450 },
];

it("backfills from the earliest balance date and stores closes in cents", async () => {
  const db = testD1();
  await seedBalances(db);
  const fake = fakeTiingo(days);
  const result = await syncPrices(env(db), db, "2030-10-10", fake.fetchFn);
  expect(result).toEqual({ skipped: false, count: 2 });
  expect(fake.seen[0]?.url.pathname).toBe("/tiingo/daily/spy/prices");
  expect(fake.seen[0]?.url.searchParams.get("startDate")).toBe("2030-10-01");
  expect(fake.seen[0]?.url.searchParams.get("endDate")).toBe("2030-10-10");
  expect(fake.seen[0]?.headers.get("authorization")).toBe("Token key-1");
  expect(fake.seen[0]?.url.search).not.toContain("key-1");
  expect(await prices(db, "SPY", "2030-10-01", "2030-10-31")).toEqual([
    { symbol: "SPY", date: "2030-10-01", closeCents: 45012 },
    { symbol: "SPY", date: "2030-10-02", closeCents: 45150 },
  ]);
});

it("continues from the last stored date", async () => {
  const db = testD1();
  await seedBalances(db);
  await syncPrices(env(db), db, "2030-10-10", fakeTiingo(days).fetchFn);
  const fake = fakeTiingo([{ date: "2030-10-03T00:00:00.000Z", close: 452 }]);
  await syncPrices(env(db), db, "2030-10-10", fake.fetchFn);
  expect(fake.seen[0]?.url.searchParams.get("startDate")).toBe("2030-10-02");
  expect(await prices(db, "SPY", "2030-10-01", "2030-10-31")).toHaveLength(3);
});

it("skips with a log line when the key is missing", async () => {
  const db = testD1();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const fake = fakeTiingo();
  expect(await syncPrices(env(db, null), db, "2030-10-10", fake.fetchFn)).toEqual({
    skipped: true,
    count: 0,
  });
  expect(fake.seen).toEqual([]);
  expect(log).toHaveBeenCalledWith(expect.stringContaining("TIINGO_API_KEY"));
  log.mockRestore();
});

it("fails loudly on an API error", async () => {
  const db = testD1();
  await expect(syncPrices(env(db), db, "2030-10-10", fakeTiingo([], 401).fetchFn)).rejects.toThrow(
    "401",
  );
});
