import { describe, expect, it } from "vitest";
import { makeCategory } from "../../../../test/builders.ts";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";
import type { WriteResult } from "../../contract.ts";

const must = async (f: WriteFixture, name: string, args: Record<string, unknown>) => {
  const outcome = await f.call(name, args);
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value as WriteResult;
};

const category = async (f: WriteFixture, id: string) =>
  f.db.prepare("SELECT * FROM categories WHERE id = ?").bind(id).first();

describe("merge_categories", () => {
  const args = { from: "Household", into: "Groceries" };

  it("counts the category and each moved transaction in a dry run", async () => {
    const f = await writeFixture();
    await f.call("update_transactions", { ids: ["t1", "t2"], set: { category: "Household" } });
    const start = await f.dump();
    const dry = await must(f, "merge_categories", { ...args, dry_run: true });
    expect(dry).toMatchObject({ change_id: null, rows_changed: 3 });
    expect(dry.summary).toBe("Merged Household into Groceries, moving 2 transactions");
    expect(await f.dump()).toEqual(start);
  });

  it("moves transactions, deletes the source, and undoes", async () => {
    const f = await writeFixture();
    await f.call("update_transactions", { ids: ["t1", "t2"], set: { category: "Household" } });
    const start = await f.dump();
    const done = await must(f, "merge_categories", args);
    expect(await category(f, "c2")).toBeNull();
    const moved = await f.db.prepare("SELECT id FROM transactions WHERE category_id = 'c1'").all();
    expect(moved.results.length).toBeGreaterThanOrEqual(2);
    await must(f, "undo_change", { change_id: done.change_id });
    expect(await f.dump()).toEqual(start);
  });

  it("replays an idempotent retry without merging twice", async () => {
    const f = await writeFixture();
    const first = await must(f, "merge_categories", { ...args, idempotency_key: "k1" });
    expect(await must(f, "merge_categories", { ...args, idempotency_key: "k1" })).toEqual(first);
    expect(await f.batches()).toHaveLength(1);
  });

  it("refuses itself, other kinds, and a connection limited to some accounts", async () => {
    const f = await writeFixture();
    await f.ledger.upsertCategories([makeCategory({ id: "c3", name: "Pay", kind: "income" })]);
    expect(await f.call("merge_categories", { from: "c1", into: "c1" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(await f.call("merge_categories", { from: "Pay", into: "Groceries" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(await f.call("merge_categories", args, { accountIds: ["a1"] })).toMatchObject({
      ok: false,
      error: { code: "account_not_allowed" },
    });
  });
});

describe("undo_change with session_id", () => {
  const edit = (id: string, notes: string) => ({ ids: [id], set: { notes } });

  it("undoes every change of a session, and the undo can be undone", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    await must(f, "update_transactions", edit("t1", "a"));
    await must(f, "update_transactions", edit("t2", "b"));
    const after = await f.dump();
    const dry = await must(f, "undo_change", { session_id: "session-1", dry_run: true });
    expect(dry).toMatchObject({ change_id: null });
    expect(dry.rows_changed).toBe(2);
    expect(await f.dump()).toEqual(after);
    const undo = await must(f, "undo_change", { session_id: "session-1" });
    expect(await f.dump()).toEqual(start);
    await must(f, "undo_change", { change_id: undo.change_id });
    expect(await f.dump()).not.toEqual(start);
  });

  it("replays an idempotent retry once", async () => {
    const f = await writeFixture();
    await must(f, "update_transactions", edit("t1", "a"));
    const args = { session_id: "session-1", idempotency_key: "u1" };
    const first = await must(f, "undo_change", args);
    expect(await must(f, "undo_change", args)).toEqual(first);
    expect(await f.batches()).toHaveLength(2);
  });

  it("needs exactly one of change_id and session_id, and a known session", async () => {
    const f = await writeFixture();
    expect(await f.call("undo_change", {})).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(await f.call("undo_change", { change_id: "x", session_id: "y" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(await f.call("undo_change", { session_id: "nope" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });

  it("treats an empty change_ids as absent and restores the data exactly", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const done = await must(f, "update_transactions", edit("t1", "a"));
    await must(f, "undo_change", { change_id: done.change_id, change_ids: [] });
    expect(await f.dump()).toEqual(start);
    expect(await f.call("undo_change", { change_ids: [] })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("refuses a bank sync session", async () => {
    const f = await writeFixture();
    await f.db
      .prepare(
        "INSERT INTO change_batches (id, at, actor_json, session_id) VALUES ('s1', '2030-01-01T00:00:00Z', '{\"kind\":\"sync\",\"source\":\"plaid\"}', 'sync-session')",
      )
      .run();
    expect(await f.call("undo_change", { session_id: "sync-session" })).toMatchObject({
      ok: false,
      error: { code: "sync_not_undoable" },
    });
  });
});

describe("undo_change with change_ids", () => {
  const edit = (id: string, notes: string) => ({ ids: [id], set: { notes } });

  it("undoes a group as one batch, replays a retry once, and the undo can be undone", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    await must(f, "update_transactions", edit("t1", "a"));
    await must(f, "update_transactions", edit("t1", "b"));
    const after = await f.dump();
    const ids = (await f.batches()).map((b) => b.id);
    const dry = await must(f, "undo_change", { change_ids: ids, dry_run: true });
    expect(dry.rows_changed).toBe(1);
    expect(await f.dump()).toEqual(after);
    const args = { change_ids: ids, idempotency_key: "g1" };
    const undo = await must(f, "undo_change", args);
    expect(await f.dump()).toEqual(start);
    expect(await must(f, "undo_change", args)).toEqual(undo);
    expect(await f.batches()).toHaveLength(3);
    await must(f, "undo_change", { change_id: undo.change_id });
    expect(await f.dump()).toEqual(after);
  });

  it("needs exactly one selector and refuses an undone or unknown group", async () => {
    const f = await writeFixture();
    expect(await f.call("undo_change", { change_ids: ["a"], session_id: "s" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    expect(await f.call("undo_change", { change_ids: ["nope", "none"] })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    await must(f, "update_transactions", edit("t1", "a"));
    await must(f, "update_transactions", edit("t1", "b"));
    const ids = (await f.batches()).map((b) => b.id);
    await must(f, "undo_change", { change_ids: ids });
    expect(await f.call("undo_change", { change_ids: ids })).toMatchObject({
      ok: false,
      error: { code: "already_undone" },
    });
  });
});

describe("update_account with source manual", () => {
  it("keeps an account whose feed ended, previews first, and undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const dry = await must(f, "update_account", {
      account: "Card",
      source: "manual",
      dry_run: true,
    });
    expect(dry.rows).toEqual([
      expect.objectContaining({
        entity: "account",
        field: "source",
        before: "plaid",
        after: "manual",
      }),
    ]);
    expect(await f.dump()).toEqual(start);
    const done = await must(f, "update_account", { account: "Card", source: "manual" });
    expect(done.summary).toBe("Kept an account by statement");
    expect(await must(f, "update_account", { account: "Card", source: "manual" })).toMatchObject({
      rows_changed: 0,
      change_id: null,
    });
    await must(f, "undo_change", { change_id: done.change_id });
    expect(await f.dump()).toEqual(start);
  });

  it("refuses an account that still has a live feed", async () => {
    const f = await writeFixture();
    await f.db.batch([
      f.db.prepare(
        `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at, error)
         VALUES ('i-live', 'Sample Bank', 'x', 't', 't', NULL)`,
      ),
      f.db.prepare("INSERT INTO plaid_item_accounts (account_id, item_id) VALUES ('a2', 'i-live')"),
    ]);
    expect(await f.call("update_account", { account: "Card", source: "manual" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", message: "this account still has a live bank feed" },
    });
  });
});

describe("apply_rules", () => {
  it("counts in a dry run, applies once, and undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const dry = await must(f, "apply_rules", { dry_run: true });
    expect(dry.rows_changed).toBeGreaterThan(0);
    expect(dry.summary).toBe(`Rules changed ${dry.rows_changed} transactions`);
    expect(await f.dump()).toEqual(start);
    const done = await must(f, "apply_rules", { idempotency_key: "r1" });
    expect(await must(f, "apply_rules", { idempotency_key: "r1" })).toEqual(done);
    expect(await must(f, "apply_rules", {})).toMatchObject({ rows_changed: 0, change_id: null });
    await must(f, "undo_change", { change_id: done.change_id });
    expect(await f.dump()).toEqual(start);
  });

  it("refuses an unknown rule", async () => {
    const f = await writeFixture();
    expect(await f.call("apply_rules", { rule: "nope" })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("reorder_rules", () => {
  it("refuses a list that misses a rule and replays a retry", async () => {
    const f = await writeFixture();
    const added = await f.ledger.createRule({
      criteria: { merchant: { op: "contains", value: "Bus" } },
      actions: { setCategoryId: "c2" },
    });
    expect(await f.call("reorder_rules", { order: [added.id] })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
    const args = { order: [added.id, "r0"], idempotency_key: "o1" };
    const first = await must(f, "reorder_rules", args);
    expect(first.rows_changed).toBe(2);
    expect(await must(f, "reorder_rules", args)).toEqual(first);
  });
});

describe("save_saved_filter", () => {
  it("creates, edits by id, refuses a taken name, and replays a retry", async () => {
    const f = await writeFixture();
    const args = { name: "Cafe", query: { text: "cafe" }, idempotency_key: "f1" };
    const made = await must(f, "save_saved_filter", args);
    expect(await must(f, "save_saved_filter", args)).toEqual(made);
    const filters = await f.ledger.savedFilters();
    expect(filters).toEqual([expect.objectContaining({ name: "Cafe", query: { text: "cafe" } })]);
    const id = filters[0]?.id as string;
    await must(f, "save_saved_filter", { id, query: { category: ["Groceries"] } });
    expect((await f.ledger.savedFilters())[0]).toMatchObject({
      name: "Cafe",
      query: { categoryIds: ["c1"] },
    });
    expect(await f.call("save_saved_filter", { name: "cafe", query: {} })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });
});
