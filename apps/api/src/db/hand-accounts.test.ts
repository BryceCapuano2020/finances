import { createAccount } from "@finances/core";
import { expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { runSync } from "../sync.ts";
import { d1Ledger } from "./ledger.ts";

const day = (n: number) => `2030-01-${String(n).padStart(2, "0")}`;

const jarAfterTenDaysOfSyncs = async () => {
  const db = testD1();
  const store = d1Ledger(db);
  const jar = { id: "hand:jar", name: "Jar", type: "cash" as const, balance_cents: 90_000 };
  await store.run(createAccount, { ...jar, today: day(1) });
  for (let n = 1; n <= 10; n += 1) await runSync(store, [], day(n));
  return { db, store };
};

const balances = async (store: ReturnType<typeof d1Ledger>) =>
  (await store.snapshot(day(1))).balanceHistory ?? [];

it("a sync stores no daily balance for an account kept by hand", async () => {
  const { db } = await jarAfterTenDaysOfSyncs();
  const { results } = await db.prepare("SELECT * FROM account_balances").all();
  expect(results).toEqual([]);
});

it("reads no balance a sync stored for one before", async () => {
  const { db, store } = await jarAfterTenDaysOfSyncs();
  const before = await balances(store);
  await db
    .prepare("INSERT OR REPLACE INTO account_balances VALUES ('hand:jar', ?, 1)")
    .bind(day(5))
    .run();
  expect(await balances(store)).toEqual(before);
});

it("moves every day since an entry dated back, across the syncs in between", async () => {
  const { db, store } = await jarAfterTenDaysOfSyncs();
  await db
    .prepare(
      `INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description,
         notes, pending, reviewed) VALUES ('hand:r', 'hand:jar', ?, -10000, 'Stall', 'Stall', '', 0, 1)`,
    )
    .bind(day(4))
    .run();
  const points = await store.netWorth(day(3), day(10));
  const since = points.filter((p) => p.date >= day(4));
  expect(since.length).toBeGreaterThan(0);
  expect(since.filter((p) => p.assetsCents !== 80_000)).toEqual([]);
});
