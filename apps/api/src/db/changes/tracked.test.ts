import type { ChangeRecord, Command, Op } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeInsight } from "../../../test/builders.ts";
import { changeFixture, dump as dumpLedger } from "../../../test/changes/fixture.ts";
import type { OverridableLedger } from "../ledger.ts";
import { TRACKED, tracked } from "./tracked.ts";

const FULL = [
  "transactions",
  "account_balances",
  "statement_imports",
  "plaid_account_links",
  "transaction_flags",
  "transaction_splits",
];

interface Row {
  key: ChangeRecord;
  values: ChangeRecord;
  owned?: (ledger: OverridableLedger) => Promise<unknown>;
}

const STAMP = "2030-01-05T00:00:00Z";

const ROWS: Record<string, Row> = {
  accounts: {
    key: { id: "a1" },
    values: {},
    owned: (l) => l.updateAccount("a1", { userName: "Bills", hidden: true }),
  },
  account_balances: {
    key: { account_id: "a1", date: "2030-01-31" },
    values: { balance_cents: 12_345 },
  },
  statement_imports: {
    key: { id: "s1" },
    values: {
      account_id: "a1",
      start_date: "2030-01-01",
      end_date: "2030-01-31",
      opening_cents: 10_000,
      closing_cents: 12_345,
      created_at: STAMP,
    },
  },
  holdings: {
    key: { account_id: "a1", symbol: "FUND" },
    values: { quantity: 2.5, value_cents: 12_345, cost_basis_cents: 10_000 },
  },
  investment_flows: {
    key: { plaid_id: "f1" },
    values: { account_id: "a1", date: "2030-01-31", amount_cents: 5_000 },
  },
  categories: {
    key: { id: "c9" },
    values: {
      name: "Pets",
      grp: "Home",
      kind: "expense",
      variability: "flexible",
      rollover: 0,
      emoji: "p",
      disabled: 0,
      kind_from_user: 0,
    },
  },
  tags: { key: { id: "g9" }, values: { name: "Trip" } },
  rules: {
    key: { id: "r9" },
    values: {
      source: "manual",
      criteria_json: '{"statementContains":"BUS"}',
      actions_json: '{"setCategoryId":"c2"}',
      position: 3,
    },
  },
  transactions: {
    key: { id: "t9" },
    values: {
      account_id: "a1",
      date: "2030-01-20",
      amount_cents: -2_500,
      merchant: "Book Shop",
      raw_description: "BOOK SHOP 12",
      category_id: "c1",
      notes: "",
      pending: 0,
      reviewed: 0,
      provider_category: null,
      logo_url: null,
      counterparty: null,
      category_confidence: null,
    },
  },
  transaction_overrides: {
    key: { transaction_id: "t3" },
    values: { category_override: 0, notes: "split", updated_at: STAMP },
  },
  transaction_tags: { key: { transaction_id: "t3" }, values: { tag_ids: ["g0"] } },
  budget_lines: {
    key: { month: "2030-01", category_id: "c1" },
    values: { planned_cents: 40_000, rollover_cents: 0, source: "manual" },
  },
  category_merges: { key: { from_id: "c8" }, values: { into_id: "c1" } },
  transfer_pairs: {
    key: { id: "p1" },
    values: { out_id: "t1", in_id: "t2", confirmed: 1, dismissed: 0 },
  },
  payback_links: {
    key: { id: "b1" },
    values: { charge_id: "t1", payback_id: "t2", confirmed: 1, dismissed: 0 },
  },
  transaction_flags: { key: { transaction_id: "t3" }, values: { reason: "unmatched" } },
  transaction_splits: {
    key: { transaction_id: "t1" },
    values: {
      lines_json: '[{"categoryId":null,"amountCents":-1},{"categoryId":null,"amountCents":-1}]',
    },
  },
  merged_imports: {
    key: { transaction_id: "monarch:t9" },
    values: { account_id: "a1", kept_id: "t1", date: "2030-01-20" },
  },
  removed_bank_rows: { key: { transaction_id: "plaid:t9" }, values: { account_id: "a1" } },
  kept_pending_edits: {
    key: { transaction_id: "plaid:t8" },
    values: {
      account_id: "a1",
      date: "2030-01-20",
      amount_cents: -100,
      merchant: "Shop",
      description: "SHOP",
      state_json: "{}",
    },
  },
  plaid_account_links: {
    key: { plaid_account_id: "p1" },
    values: { item_id: "item1", monarch_account_id: "a1", confirmed_at: STAMP },
  },
  plaid_items: {
    key: { item_id: "item1" },
    values: {},
    owned: (l) =>
      l.run(
        write({
          kind: "update",
          table: "plaid_items",
          key: { item_id: "item1" },
          values: { status: "live", cursor: "c1" },
        }),
        null,
      ),
  },
  plaid_item_accounts: { key: { account_id: "plaid:p1" }, values: { item_id: "item1" } },
  plaid_raw_transactions: {
    key: { transaction_id: "plaid:x1" },
    values: { json: "{}", updated_at: STAMP },
  },
  plaid_raw_accounts: {
    key: { account_id: "plaid:p1" },
    values: { json: "{}", updated_at: STAMP },
  },
  saved_filters: { key: { id: "f1" }, values: { name: "Buses", query_json: "{}" } },
  budget_settings: {
    key: { id: 1 },
    values: {
      savings_target_cents: 50_000,
      capped_category_ids_json: "[]",
      off_category_ids_json: "[]",
      sinking_funds_json: "[]",
      buffer_target_cents: null,
    },
  },
  view_settings: { key: { id: 1 }, values: { spending_chart: "difference", compare_to: "usual" } },
  preferences: { key: { key: "showCents" }, values: { value_json: "true" } },
  recurring_decisions: {
    key: { stream_key: "s0" },
    values: { decision: "confirmed", decided_at: STAMP },
  },
  recurring_streams: {
    key: { id: "s0" },
    values: {
      source: "detected",
      merchant: "Fiber Co",
      cadence: "monthly",
      amount_cents: -5_500,
      account_id: null,
      category_id: null,
      last_date: "2030-01-05",
      next_date: "2030-02-05",
    },
  },
  schedule_entries: {
    key: { id: "manual:e1" },
    values: {
      kind: "bill",
      name: "Fiber Co",
      payees_json: '["Fiber Co"]',
      category_id: null,
      account_id: "a1",
      amount_cents: -5_500,
      amount_varies: 0,
      cadence_json: '{"every":"month","interval":1,"day":5}',
      anchor: "2030-01-05",
      ends_on: null,
      state: "confirmed",
      strength: null,
      dismissed_edits_json: "[]",
      updated_at: STAMP,
    },
  },
  insights: { key: { key: "k1" }, values: {}, owned: (l) => l.dismissInsight("k1") },
};

// Goals stay tracked so old change rows render. Nothing writes or undoes them.
const LIVE = TRACKED.map((t) => t.table).filter((table) => table !== "goals");

const write = (op: Op): Command<null> => ({
  name: `test_${op.kind}`,
  object: "transaction",
  destructive: op.kind === "delete",
  parse: () => ({ ok: true, value: null }),
  reads: () => [],
  plan: () => ({ ok: true, plan: { ops: [op], preview: [] } }),
});

const dump = (db: D1Database) =>
  dumpLedger(
    db,
    TRACKED.map((t) => t.table),
  );

const seeded = async () => {
  const fixture = await changeFixture();
  const { db, ledger } = fixture;
  await ledger.saveInsights([makeInsight()]);
  await db.batch([
    db.prepare("INSERT INTO tags (id, name) VALUES ('g0', 'Seeded')"),
    db.prepare(
      `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, status, created_at, updated_at)
       VALUES ('item1', 'Test Bank', 'x', 'preview', '${STAMP}', '${STAMP}')`,
    ),
  ]);
  return fixture;
};

const columnsOf = async (db: D1Database, table: string) =>
  (await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()).results.map(
    (c) => c.name,
  );

describe("tracked tables", () => {
  it.each(FULL)("tracks every column of %s", async (table) => {
    const { db } = await changeFixture();
    expect(tracked(table).columns.sort()).toEqual((await columnsOf(db, table)).sort());
  });

  it("tracks closing and keeping an account by statement", async () => {
    const { db, ledger, undoLatest } = await seeded();
    const before = await dump(db);
    await ledger.run(
      write({
        kind: "update",
        table: "accounts",
        key: { id: "a1" },
        values: { closed_on: "2030-01-31", source: "manual" },
      }),
      null,
    );
    const row = await db.prepare("SELECT closed_on, source FROM accounts WHERE id = 'a1'").first();
    expect(row).toEqual({ closed_on: "2030-01-31", source: "manual" });
    await undoLatest();
    expect(await dump(db)).toEqual(before);
  });

  it("has a round trip row for every tracked table but the retired one", () => {
    expect(Object.keys(ROWS).sort()).toEqual(LIVE.sort());
  });

  it.each(LIVE)("undo and its undo round-trip on %s", async (table) => {
    const { db, ledger, undoLatest } = await seeded();
    const row = ROWS[table] as Row;
    const { owned } = row;
    const steps = owned
      ? [() => owned(ledger)]
      : (["upsert", "delete"] as const).map(
          (kind) => () =>
            ledger.run(write({ kind, table, key: row.key, values: row.values }), null),
        );
    for (const [i, step] of steps.entries()) {
      const before = await dump(db);
      await step();
      const after = await dump(db);
      expect(after, `step ${i} changed ${table}`).not.toEqual(before);
      await undoLatest();
      expect(await dump(db), `undo of step ${i}`).toEqual(before);
      await undoLatest();
      expect(await dump(db), `undo of the undo of step ${i}`).toEqual(after);
    }
  });

  it("undoes an import: its transactions, its balance and its statement row", async () => {
    const { db, ledger, undoLatest } = await seeded();
    const start = await dump(db);
    const ops: Op[] = [
      {
        kind: "upsert",
        table: "statement_imports",
        key: { id: "s1" },
        values: ROWS.statement_imports?.values ?? {},
      },
      ...["t7", "t8"].map(
        (id): Op => ({
          kind: "upsert",
          table: "transactions",
          key: { id },
          values: ROWS.transactions?.values ?? {},
        }),
      ),
      {
        kind: "upsert",
        table: "account_balances",
        key: { account_id: "a1", date: "2030-01-31" },
        values: { balance_cents: 12_345 },
      },
    ];
    const importing: Command<null> = {
      ...write(ops[0] as Op),
      plan: () => ({ ok: true, plan: { ops, preview: [] } }),
    };
    await ledger.run(importing, null);
    const imported = await dump(db);
    expect(imported.statement_imports).toHaveLength(1);
    expect(imported.transactions?.length).toBe((start.transactions?.length ?? 0) + 2);
    await undoLatest();
    expect(await dump(db)).toEqual(start);
    await undoLatest();
    expect(await dump(db)).toEqual(imported);
  });
});
