import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";
import { transactionPage } from "./ledger-transactions.ts";

const NOW = "2030-06-30T12:00:00Z";
const day = (n: number) => `2030-06-${String(n).padStart(2, "0")}`;
const MOVES: Record<string, string> = { t03: day(20), t15: day(1), t09: day(9), t12: "2030-05-31" };

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW);
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory()]);
  await ledger.upsertTransactions(
    Array.from({ length: 20 }, (_, i) =>
      makeTransaction({ id: `t${String(i).padStart(2, "0")}`, date: day(Math.floor(i / 2) + 1) }),
    ),
  );
  for (const [id, date] of Object.entries(MOVES))
    expect(await ledger.setOverride(id, { date })).toBe(true);
  return { db, ledger };
};

const expected = (from = "2000-01-01", to = "2100-01-01") =>
  Array.from({ length: 20 }, (_, i) => {
    const id = `t${String(i).padStart(2, "0")}`;
    return { id, date: MOVES[id] ?? day(Math.floor(i / 2) + 1) };
  })
    .filter((t) => t.date >= from && t.date <= to)
    .sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date)))
    .map((t) => t.id);

const ids = (rows: Transaction[]) => rows.map((t) => t.id);

describe("transaction pages", () => {
  it.each(["accountIds", "categoryIds", "tagIds"])(
    "take more %s than D1 binds values",
    async (key) => {
      const { ledger } = await setup();
      const picked = Array.from({ length: 101 }, (_, i) => `none${i}`);
      const query = { from: day(1), to: day(30), limit: 5, [key]: picked };
      expect(await ledger.transactions(query)).toEqual([]);
    },
  );

  it("walk every row in effective date order by cursor, moved dates included", async () => {
    const { ledger } = await setup();
    const seen: string[] = [];
    let before: { date: string; id: string } | undefined;
    for (let page = 0; page < 10; page++) {
      const rows = await ledger.transactions({ limit: 3, ...(before ? { before } : {}) });
      seen.push(...ids(rows));
      const last = rows.at(-1);
      if (!last) break;
      before = { date: last.date, id: last.id };
    }
    expect(seen).toEqual(expected());
  });

  it("walk the same order by offset", async () => {
    const { ledger } = await setup();
    const pages = await Promise.all(
      [0, 4, 8, 12, 16].map((offset) => ledger.transactions({ limit: 4, offset })),
    );
    expect(pages.flatMap(ids)).toEqual(expected());
  });

  it("filter a date window by the moved date, not the bank date", async () => {
    const { ledger } = await setup();
    const rows = await ledger.transactions({ limit: 50, from: day(9), to: day(20) });
    expect(ids(rows)).toEqual(expected(day(9), day(20)));
    expect(ids(rows)).toContain("t03");
    expect(ids(rows)).not.toContain("t15");
  });

  it("load the snapshot window by the moved date", async () => {
    const { ledger } = await setup();
    const snapshot = await ledger.snapshot(day(1), day(30));
    expect(ids(snapshot.transactions)).toEqual(expected(day(1), day(30)));
    expect(ids(snapshot.transactions)).not.toContain("t12");
  });

  it("read rows without a moved date from the date index", async () => {
    const { db } = await setup();
    const { sql, params } = transactionPage({ limit: 500, before: { date: day(5), id: "t09" } });
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .bind(...params)
      .all<{ detail: string }>();
    const details = plan.results.map((r) => r.detail).join("\n");
    expect(details).toMatch(/USING (COVERING )?INDEX transactions_date_id/);
    expect(details).toMatch(/USING (COVERING )?INDEX transaction_overrides_date/);
  });

  it("name the accounts with rows in a window by the moved date", async () => {
    const { ledger } = await setup();
    await ledger.upsertAccounts([
      makeAccount({ id: "acct-2", externalId: "ext-2", name: "Second" }),
    ]);
    await ledger.upsertTransactions([
      makeTransaction({ id: "x1", accountId: "acct-2", date: "2030-06-02" }),
      makeTransaction({ id: "x2", accountId: "acct-2", date: "2030-06-25" }),
    ]);
    const first = "a1";
    expect(await ledger.accountIdsWithRows(day(1), day(30))).toEqual([first, "acct-2"].sort());
    expect(await ledger.accountIdsWithRows(day(21), day(24))).toEqual([]);
    expect(await ledger.accountIdsWithRows("2030-05-31", "2030-05-31")).toEqual([first]);
    expect(await ledger.setOverride("x2", { date: "2030-04-10" })).toBe(true);
    expect(await ledger.accountIdsWithRows(day(20), day(30))).toEqual([first]);
  });
});
