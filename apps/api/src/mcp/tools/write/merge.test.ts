import { applyBankChanges, type BankRow } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../../../test/builders.ts";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import type { Outcome, WriteResult } from "../../contract.ts";

const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value;
};

const SURE = [
  ["Corner Market", "CORNER MARKET #12 8841"],
  ["Netflix", "NETFLIX.COM 4411"],
  ["Gym", "CITY GYM MEMBERSHIP"],
  ["Pharmacy", "PHARMACY 0042 STORE"],
  ["Bakery", "BAKERY CO 77"],
  ["Hardware", "HARDWARE DEPOT 12"],
  ["Cinema", "CINEMA PLEX 8"],
  ["Books", "BOOKS AND MORE"],
];
const LIKELY = [
  ["Gas Station", "XX OIL 5523"],
  ["Lunch", "POS DEBIT 9981"],
];

const seed = async (f: WriteFixture) => {
  await f.ledger.upsertAccounts([
    makeAccount({
      id: "old",
      name: "Monarch",
      externalId: "m-old",
      type: "credit",
      subtype: "credit_card",
      closedOn: "2030-01-20",
    }),
    makeAccount({
      id: "bank",
      source: "plaid",
      name: "Rewards Card",
      externalId: "p-bank",
      type: "credit",
      subtype: "credit_card",
    }),
  ]);
  const both = [...SURE, ...LIKELY];
  const rows = both.flatMap(([cleaned, raw], i) => {
    const day = 5 + i;
    const amountCents = -(1_100 + i * 137);
    return [
      makeTransaction({
        id: `monarch:${i}`,
        accountId: "old",
        date: `2030-01-${String(day).padStart(2, "0")}`,
        amountCents,
        merchant: cleaned as string,
        categoryId: "c1",
      }),
      makeTransaction({
        id: `plaid:${i}`,
        accountId: "bank",
        date: `2030-01-${String(day + (i % 2) + 1).padStart(2, "0")}`,
        amountCents,
        merchant: raw as string,
        rawDescription: raw as string,
        categoryId: null,
      }),
    ];
  });
  await f.ledger.upsertTransactions([
    ...rows,
    makeTransaction({
      id: "monarch:tied",
      accountId: "old",
      date: "2030-01-20",
      amountCents: -777,
      merchant: "Parking",
    }),
    makeTransaction({
      id: "plaid:tied1",
      accountId: "bank",
      date: "2030-01-19",
      amountCents: -777,
      merchant: "Parking",
    }),
    makeTransaction({
      id: "plaid:tied2",
      accountId: "bank",
      date: "2030-01-21",
      amountCents: -777,
      merchant: "Parking",
    }),
    makeTransaction({
      id: "monarch:ancient",
      accountId: "old",
      date: "2029-06-01",
      amountCents: -4_000,
      merchant: "Old Shop",
    }),
    makeTransaction({
      id: "plaid:later",
      accountId: "bank",
      date: "2030-01-28",
      amountCents: -2_500,
      merchant: "New Shop",
    }),
  ]);
  await f.ledger.setOverride("monarch:0", { categoryId: "c2", notes: "split with roommate" });
  await f.db.batch([
    f.db.prepare("DELETE FROM change_rows"),
    f.db.prepare("DELETE FROM change_batches"),
  ]);
};

const merged = (r: WriteResult) =>
  (r.report?.[0] as { counts: Record<string, number> } | undefined)?.counts;

const spent = async (f: WriteFixture) => {
  const out = value(await f.call("get_spending", { month: "2030-01" }));
  return (out as unknown as { total_cents: number }).total_cents;
};

describe("merging a repeated bank link", () => {
  it("finds the pairs, merges the account in one batch and undoes it", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([
      makeCategory(),
      makeCategory({ id: "c2", name: "Household" }),
    ]);
    await seed(f);
    const start = await f.dump();
    const spentBefore = await spent(f);

    const found = value(
      await f.call("find_duplicates", { account: "Monarch", other_account: "Rewards Card" }),
    ) as unknown as {
      counts: Record<string, number>;
      pairs: { keep_id: string; remove_id: string; confidence: string; carries: string[] }[];
    };
    expect(found.counts).toMatchObject({ sure: 8, likely: 2, tied: 1 });
    expect(found.pairs.every((p) => p.keep_id.startsWith("plaid:"))).toBe(true);
    expect(found.pairs.find((p) => p.remove_id === "monarch:0")?.carries).toEqual([
      "category",
      "notes",
    ]);

    const args = {
      from_account: "Monarch",
      into_account: "Rewards Card",
      pairs: "sure_and_likely",
      idempotency_key: "repair-1",
    };
    expect(await f.call("merge_accounts", args)).toMatchObject({
      ok: false,
      error: { code: "dry_run_required" },
    });
    const dry = value(await f.call("merge_accounts", { ...args, dry_run: true }));
    expect(merged(dry)).toEqual({ merged: 10, moved: 1, left_in_from: 1, tied: 1 });
    expect(dry.preview_handle).toBeTruthy();
    expect(await f.batches()).toHaveLength(0);

    const done = value(
      await f.call("merge_accounts", { ...args, preview_handle: dry.preview_handle }),
    );
    const again = value(
      await f.call("merge_accounts", { ...args, preview_handle: dry.preview_handle }),
    );
    expect(again).toEqual(done);
    const batches = await f.batches();
    expect(batches).toHaveLength(1);

    const after = value(
      await f.call("find_duplicates", { account: "Monarch", other_account: "Rewards Card" }),
    ) as unknown as { counts: Record<string, number> };
    expect(after.counts.sure).toBe(0);
    expect(after.counts.likely).toBe(0);
    const removed = SURE.concat(LIKELY).reduce((sum, _, i) => sum + 1_100 + i * 137, 0);
    expect(spentBefore - (await spent(f))).toBe(removed);

    const carried = value(await f.call("search_transactions", { ids: ["plaid:0"] })) as unknown as {
      rows: { notes: string; category_id: string }[];
    };
    expect(carried.rows[0]).toMatchObject({ notes: "split with roommate", category_id: "c2" });
    const left = value(await f.call("search_transactions", { unmatched: true })) as unknown as {
      rows: { id: string }[];
    };
    expect(left.rows).toEqual([]);

    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });
});

describe("merge_transactions with a feed row", () => {
  it("gives the kept bank row the removed row's name, category and reviewed flag", async () => {
    const f = await writeFixture();
    await seed(f);
    await f.ledger.setOverride("monarch:3", { reviewed: true });
    await f.db
      .prepare("UPDATE transactions SET merchant = raw_description WHERE id = 'plaid:3'")
      .run();
    const args = { pairs: [{ keep_id: "plaid:3", remove_id: "monarch:3" }] };
    const dry = value(await f.call("merge_transactions", { ...args, dry_run: true }));
    const removal = dry.rows.find((r) => r.entity_id === "monarch:3" && r.field === "*");
    expect(removal?.before).toEqual({
      date: "2030-01-08",
      merchant: "Pharmacy",
      amount_cents: -1_511,
      category_id: "c1",
    });
    const reviewed = dry.rows.find((r) => r.entity_id === "plaid:3" && r.field === "reviewed");
    expect(reviewed?.after).toBe(true);
    expect(dry.report).toEqual([
      {
        keep_id: "plaid:3",
        removed_id: "monarch:3",
        carried: ["category", "merchant", "reviewed"],
      },
    ]);
    value(await f.call("merge_transactions", args));
    const kept = value(await f.call("search_transactions", { ids: ["plaid:3"] })) as unknown as {
      rows: { merchant: string; category_id: string; reviewed: boolean }[];
    };
    expect(kept.rows[0]).toMatchObject({ merchant: "Pharmacy", category_id: "c1", reviewed: true });
  });

  it("keeps a removed bank row gone after sync and restores one copy on undo", async () => {
    const f = await writeFixture();
    await seed(f);
    const start = await f.dump();
    const done = value(
      await f.call("merge_transactions", {
        pairs: [{ keep_id: "monarch:1", remove_id: "plaid:1" }],
      }),
    );
    expect(done.report).toEqual([{ keep_id: "monarch:1", removed_id: "plaid:1", carried: [] }]);
    expect(done.rows_changed).toBe(1);
    const tomb = await f.db.prepare("SELECT * FROM removed_bank_rows").all();
    const was = { date: "2030-01-08", amount_cents: -1_237, description: "NETFLIX.COM 4411" };
    expect(tomb.results).toEqual([{ transaction_id: "plaid:1", account_id: "bank", ...was }]);
    const feed: BankRow = {
      id: "plaid:1",
      account_id: "bank",
      date: "2030-01-07",
      amount_cents: -1_237,
      pending: false,
      merchant: "NETFLIX.COM 4411",
      raw_description: "NETFLIX.COM 4411",
      provider_category: null,
      category_confidence: null,
      logo_url: null,
      counterparty: null,
      pending_transaction_id: null,
    };
    const sync = () =>
      f.ledger.run(applyBankChanges, {
        item_id: "item",
        rows: [feed],
        removed: [],
        pair_ids: [],
        link_ids: [],
      });
    const copies = async () =>
      (
        await f.db.prepare("SELECT COUNT(*) AS n FROM transactions WHERE id = 'plaid:1'").first<{
          n: number;
        }>()
      )?.n;
    expect((await sync()).ok).toBe(true);
    expect(await copies()).toBe(0);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
    expect(await copies()).toBe(1);
    expect((await sync()).ok).toBe(true);
    expect(await copies()).toBe(1);
  });

  it("reports a clash of hand-set categories and keeps the kept row's", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([
      makeCategory(),
      makeCategory({ id: "c2", name: "Household" }),
    ]);
    await seed(f);
    await f.ledger.setOverride("plaid:2", { categoryId: "c1" });
    await f.ledger.setOverride("monarch:2", { categoryId: "c2" });
    const done = value(
      await f.call("merge_transactions", {
        pairs: [{ keep_id: "plaid:2", remove_id: "monarch:2" }],
      }),
    );
    expect(done.report).toEqual([
      {
        keep_id: "plaid:2",
        removed_id: "monarch:2",
        carried: ["merchant"],
        conflict: { field: "category", kept: "c1", removed: "c2" },
      },
    ]);
  });

  it("clears the unmatched flag on the kept row", async () => {
    const f = await writeFixture();
    await seed(f);
    await f.db
      .prepare(
        "INSERT INTO transaction_flags (transaction_id, reason) VALUES ('plaid:3', 'unmatched')",
      )
      .run();
    const flagged = () =>
      f
        .call("search_transactions", { unmatched: true })
        .then((o) => (value(o) as unknown as { rows: { id: string }[] }).rows);
    expect(await flagged()).toHaveLength(1);
    value(
      await f.call("merge_transactions", {
        pairs: [{ keep_id: "plaid:3", remove_id: "monarch:3" }],
      }),
    );
    expect(await flagged()).toEqual([]);
  });

  it("carries a split on the removed row and keeps the category totals", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([
      makeCategory(),
      makeCategory({ id: "c2", name: "Household" }),
    ]);
    await seed(f);
    const lines = JSON.stringify([
      { category_id: "c1", amount_cents: -1_000 },
      { category_id: "c2", amount_cents: -511 },
    ]);
    await f.db
      .prepare(
        "INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('monarch:3', ?)",
      )
      .bind(lines)
      .run();
    const breakdown = async () =>
      (
        value(await f.call("get_spending", { month: "2030-01" })) as unknown as {
          breakdown: unknown;
        }
      ).breakdown;
    const before = await breakdown();
    value(
      await f.call("merge_transactions", {
        pairs: [{ keep_id: "plaid:3", remove_id: "monarch:3" }],
      }),
    );
    const kept = await f.db
      .prepare("SELECT lines_json FROM transaction_splits WHERE transaction_id = 'plaid:3'")
      .first<{ lines_json: string }>();
    expect(kept?.lines_json).toBe(lines);
    expect(await breakdown()).toEqual(before);
  });

  it("refuses unequal amounts", async () => {
    const f = await writeFixture();
    await seed(f);
    expect(
      await f.call("merge_transactions", { pairs: [{ keep_id: "plaid:1", remove_id: "plaid:2" }] }),
    ).toMatchObject({ ok: false, error: { code: "amount_mismatch" } });
  });
});

describe("one account holding feed rows and moved Monarch rows", () => {
  it("pairs twins inside the account and merges them in one batch", async () => {
    const f = await writeFixture();
    await f.ledger.upsertAccounts([
      makeAccount({ id: "bank", source: "plaid", name: "Joint Card", externalId: "p-joint" }),
    ]);
    const day = (n: number) => new Date(Date.UTC(2030, 0, 1 + n)).toISOString().slice(0, 10);
    const twins = Array.from({ length: 162 }, (_, i) => i);
    const rows = [
      ...Array.from({ length: 1_070 }, (_, i) =>
        makeTransaction({
          id: `plaid:f${i}`,
          accountId: "bank",
          date: day(i % 300),
          amountCents: i < 162 ? -(1_000 + i * 3) : -(50_000 + i * 7),
          merchant: `SHOP ${i} POS`,
          rawDescription: `SHOP ${i} POS`,
        }),
      ),
      ...twins.map((i) =>
        makeTransaction({
          id: `monarch:${i}`,
          accountId: "bank",
          date: day((i % 300) + (i % 6)),
          amountCents: -(1_000 + i * 3),
          merchant: `Store ${i}`,
        }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        makeTransaction({
          id: `monarch:x${i}`,
          accountId: "bank",
          date: day(i),
          amountCents: -(90_000 + i),
          merchant: "Odd",
        }),
      ),
    ];
    await f.ledger.upsertTransactions(rows);
    const found = value(
      await f.call("find_duplicates", { account: "Joint Card", window_days: 5, limit: 200 }),
    ) as unknown as {
      counts: Record<string, number>;
      pairs: { keep_id: string; remove_id: string }[];
    };
    expect(
      Object.values(found.counts)
        .slice(0, 3)
        .reduce((a, b) => a + b, 0),
    ).toBe(162);
    expect(found.counts.only_other).toBe(5);
    expect(found.pairs.every((p) => p.keep_id.startsWith("plaid:"))).toBe(true);
    const pairs = found.pairs.map((p) => ({ keep_id: p.keep_id, remove_id: p.remove_id }));
    expect(await f.call("merge_transactions", { pairs })).toMatchObject({
      ok: false,
      error: { code: "dry_run_required" },
    });
    const dry = value(await f.call("merge_transactions", { pairs, dry_run: true }));
    const done = value(
      await f.call("merge_transactions", { pairs, preview_handle: dry.preview_handle }),
    );
    expect(done.rows_changed).toBe(162);
    const left = (
      await f.db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>()
    )?.n;
    expect(left).toBe(1_070 + 5 + 6);
  });
});
