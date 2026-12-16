import { pairRows } from "@finances/core";
import { describe, expect, it } from "vitest";
import {
  BANK,
  bankId,
  expectedMonthSums,
  ingotId,
  repairWorld,
} from "../../../../test/mcp/repair-world.ts";
import type { Outcome } from "../../contract.ts";

const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value;
};

interface Found {
  counts: Record<string, number>;
  pairs: { keep_id: string; remove_id: string; confidence: string }[];
}

const rowsOf = async (db: D1Database) =>
  (
    await db
      .prepare(
        "SELECT id, date, amount_cents, merchant, raw_description, pending FROM transactions WHERE account_id = ?",
      )
      .bind(BANK)
      .all<{
        id: string;
        date: string;
        amount_cents: number;
        merchant: string;
        raw_description: string;
        pending: number;
      }>()
  ).results.map((r) => ({ ...r, pending: r.pending === 1 }));

const monthSums = async (db: D1Database) =>
  Object.fromEntries(
    (
      await db
        .prepare(
          "SELECT substr(date, 1, 7) AS month, SUM(amount_cents) AS cents FROM transactions WHERE account_id = ? GROUP BY month",
        )
        .bind(BANK)
        .all<{ month: string; cents: number }>()
    ).results.map((r) => [r.month, r.cents]),
  );

const first = (db: D1Database, sql: string, ...args: string[]) =>
  db
    .prepare(sql)
    .bind(...args)
    .first<Record<string, unknown>>();

describe("repairing a card that a link left with both copies of every twin", () => {
  it("starts out counted twice", async () => {
    const f = await repairWorld();
    const rows = await rowsOf(f.db);
    const bank = rows.filter((r) => r.id.startsWith("plaid:"));
    expect(
      pairRows(
        bank,
        rows.filter((r) => !r.id.startsWith("plaid:")),
        5,
      ).pairs,
    ).toHaveLength(14);
    expect((await monthSums(f.db)) satisfies Record<string, number>).not.toEqual(expectedMonthSums);
  });

  it("merges every sure, likely and tied pair with the bank row kept, then counts each once", async () => {
    const f = await repairWorld();
    const start = await f.dump();
    const found = value(
      await f.call("find_duplicates", { account: "Juniper Card", window_days: 5, limit: 200 }),
    ) as unknown as Found;
    expect(found.pairs).toHaveLength(14);
    expect(found.pairs.every((p) => p.keep_id.startsWith("plaid:"))).toBe(true);
    const pairs = found.pairs.map((p) => ({ keep_id: p.keep_id, remove_id: p.remove_id }));
    const dry = value(await f.call("merge_transactions", { pairs, dry_run: true }));
    const done = value(
      await f.call("merge_transactions", { pairs, preview_handle: dry.preview_handle }),
    );
    const rows = await rowsOf(f.db);
    expect(
      pairRows(
        rows.filter((r) => r.id.startsWith("plaid:")),
        rows.filter((r) => !r.id.startsWith("plaid:")),
        5,
      ).pairs,
    ).toEqual([]);
    expect(await monthSums(f.db)).toEqual(expectedMonthSums);
    const again = value(
      await f.call("find_duplicates", { account: "Juniper Card", window_days: 5, limit: 200 }),
    ) as unknown as Found;
    expect(again.pairs).toEqual([]);

    const override = await first(
      f.db,
      "SELECT category_id, category_override, notes, reviewed FROM transaction_overrides WHERE transaction_id = ?",
      bankId("a0"),
    );
    expect(override).toMatchObject({ category_id: "c2", category_override: 1 });
    expect(
      (
        await first(
          f.db,
          "SELECT notes FROM transaction_overrides WHERE transaction_id = ?",
          bankId("a1"),
        )
      )?.notes,
    ).toBe("shared dinner");
    expect(
      (
        await first(
          f.db,
          "SELECT reviewed FROM transaction_overrides WHERE transaction_id = ?",
          bankId("b1"),
        )
      )?.reviewed,
    ).toBe(1);
    expect(
      await first(
        f.db,
        "SELECT tag_id FROM transaction_tags WHERE transaction_id = ?",
        bankId("b0"),
      ),
    ).toEqual({ tag_id: "t9" });
    expect(
      await first(
        f.db,
        "SELECT 1 AS n FROM transaction_splits WHERE transaction_id = ?",
        bankId("b2"),
      ),
    ).toEqual({ n: 1 });
    expect(await first(f.db, "SELECT charge_id FROM payback_links")).toEqual({
      charge_id: bankId("a3"),
    });
    expect(await first(f.db, "SELECT in_id FROM transfer_pairs")).toEqual({ in_id: bankId("g0") });

    const flagged = (
      value(await f.call("search_transactions", { unmatched: true })) as unknown as {
        rows: { id: string }[];
      }
    ).rows.map((r) => r.id);
    expect(flagged.sort()).toEqual(["monarch:ingot_only", "plaid:bank_only"]);
    expect(ingotId("a0")).toBe("monarch:a0");

    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });
});
