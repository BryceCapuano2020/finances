import { splitTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { type WriteFixture, writeFixture } from "../../../../test/mcp/write-fixture.ts";

const rowsOf = async (f: WriteFixture, sql: string) =>
  (await f.db.prepare(sql).all<Record<string, unknown>>()).results;

const accountOf = async (f: WriteFixture, id: string) =>
  await f.db
    .prepare("SELECT account_id FROM transactions WHERE id = ?")
    .bind(id)
    .first<string>("account_id");

const exists = async (f: WriteFixture, id: string) =>
  (await f.db.prepare("SELECT 1 AS x FROM transactions WHERE id = ?").bind(id).first()) !== null;

const value = <T>(o: { ok: boolean; value?: T; error?: unknown }): T => {
  if (!o.ok) throw new Error(JSON.stringify(o.error));
  return o.value as T;
};

describe("update_transactions refuses undo-only fields", () => {
  it("does not apply categoryFromUser through MCP", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const out = await f.call("update_transactions", {
      updates: [{ id: "t1", set: { categoryFromUser: true } }],
    });
    expect(out.ok).toBe(false);
    expect(await f.dump()).toEqual(start);
  });
});

describe("update_transactions with updates", () => {
  const args = {
    updates: [
      { id: "t1", set: { notes: "one", reviewed: true } },
      { id: "t2", set: { notes: "two" } },
    ],
  };

  it("previews, applies per-row values, and undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const dry = value(await f.call("update_transactions", { ...args, dry_run: true }));
    expect(dry.change_id).toBeNull();
    expect(await f.dump()).toEqual(start);
    const done = value(await f.call("update_transactions", args));
    expect(done.rows_changed).toBe(2);
    expect(
      await rowsOf(f, "SELECT transaction_id, notes FROM transaction_overrides ORDER BY 1"),
    ).toEqual([
      { transaction_id: "t1", notes: "one" },
      { transaction_id: "t2", notes: "two" },
    ]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("replays the same idempotency key without a second batch", async () => {
    const f = await writeFixture();
    const first = value(await f.call("update_transactions", { ...args, idempotency_key: "k1" }));
    const count = (await f.batches()).length;
    const again = value(await f.call("update_transactions", { ...args, idempotency_key: "k1" }));
    expect(again.change_id).toBe(first.change_id);
    expect((await f.batches()).length).toBe(count);
  });

  it("takes exactly one selector", async () => {
    const f = await writeFixture();
    const both = await f.call("update_transactions", { ...args, ids: ["t1"], set: { notes: "x" } });
    expect(both).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    const none = await f.call("update_transactions", { set: { notes: "x" } });
    expect(none).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});

describe("update_transactions merchant and date", () => {
  it("renames and re-dates, then undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const set = { merchant: "Corner Cafe", date: "2026-01-20" };
    const done = value(await f.call("update_transactions", { ids: ["t1"], set }));
    expect(await rowsOf(f, "SELECT merchant, date FROM transaction_overrides")).toEqual([
      { merchant: "Corner Cafe", date: "2026-01-20" },
    ]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("refuses a date after today and changes nothing", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    expect(
      await f.call("update_transactions", { ids: ["t1"], set: { date: "2099-01-01" } }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await f.dump()).toEqual(start);
  });

  it("refuses a blank merchant and a goal", async () => {
    const f = await writeFixture();
    expect(
      await f.call("update_transactions", { ids: ["t1"], set: { goal: "Nope" } }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(
      await f.call("update_transactions", { ids: ["t1"], set: { merchant: " " } }),
    ).toMatchObject({ ok: false, error: { code: "invalid_input" } });
  });
});

describe("update_transactions set.account", () => {
  it("moves manual rows by name, then undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const args = { ids: ["t6"], set: { account: "Old Savings" } };
    const dry = value(await f.call("update_transactions", { ...args, dry_run: true }));
    expect(dry.rows.map((r) => [r.field, r.before, r.after])).toEqual([["account_id", "a3", "a4"]]);
    expect(await accountOf(f, "t6")).toBe("a3");
    const done = value(await f.call("update_transactions", { ...args, idempotency_key: "m1" }));
    expect(await accountOf(f, "t6")).toBe("a4");
    const again = value(await f.call("update_transactions", { ...args, idempotency_key: "m1" }));
    expect(again.change_id).toBe(done.change_id);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("moves a feed row, tombstones it, and undoes the tombstone", async () => {
    const f = await writeFixture();
    await f.db.prepare("UPDATE transactions SET id = 'plaid:t3' WHERE id = 't3'").run();
    const start = await f.dump();
    const done = value(
      await f.call("update_transactions", { ids: ["plaid:t3"], set: { account: "a3" } }),
    );
    expect(await accountOf(f, "plaid:t3")).toBe("a3");
    const tomb = await f.db.prepare("SELECT * FROM removed_bank_rows").all();
    const was = { date: null, amount_cents: null, description: null };
    expect(tomb.results).toEqual([{ transaction_id: "plaid:t3", account_id: "a2", ...was }]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("allows a move out of a closed feed account", async () => {
    const f = await writeFixture();
    await f.db.prepare("UPDATE accounts SET closed_on = '2030-01-20' WHERE id = 'a2'").run();
    value(await f.call("update_transactions", { ids: ["t3"], set: { account: "a3" } }));
    expect(await accountOf(f, "t3")).toBe("a3");
  });

  it("refuses an unknown account", async () => {
    const f = await writeFixture();
    const out = await f.call("update_transactions", { ids: ["t6"], set: { account: "Nowhere" } });
    expect(out).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("delete_transactions", () => {
  it("previews, deletes with notes and tags, retries by key, and undoes", async () => {
    const f = await writeFixture();
    value(await f.call("update_transactions", { ids: ["t1"], set: { notes: "keep me" } }));
    const start = await f.dump();
    const args = { ids: ["t1", "t2"] };
    const dry = value(await f.call("delete_transactions", { ...args, dry_run: true }));
    expect(dry.rows_changed).toBe(2);
    expect(await exists(f, "t1")).toBe(true);
    const done = value(await f.call("delete_transactions", { ...args, idempotency_key: "d1" }));
    expect(done.summary).toBe("Deleted 2 transactions");
    expect(await exists(f, "t1")).toBe(false);
    expect(await rowsOf(f, "SELECT * FROM transaction_overrides")).toEqual([]);
    expect(await rowsOf(f, "SELECT * FROM transaction_tags")).toEqual([]);
    const count = (await f.batches()).length;
    const again = value(await f.call("delete_transactions", { ...args, idempotency_key: "d1" }));
    expect(again.change_id).toBe(done.change_id);
    expect((await f.batches()).length).toBe(count);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("deletes by query", async () => {
    const f = await writeFixture();
    const done = value(await f.call("delete_transactions", { query: { account: ["Cash Box"] } }));
    expect(done.rows_changed).toBe(1);
    expect(await exists(f, "t6")).toBe(false);
  });

  it("refuses linked rows, then unlinks and restores the links on undo", async () => {
    const f = await writeFixture();
    value(
      await f.call("link_transactions", {
        kind: "payback",
        action: "link",
        charge_id: "t6",
        payback_id: "t4",
      }),
    );
    const start = await f.dump();
    const refused = await f.call("delete_transactions", { ids: ["t4"] });
    expect(refused).toMatchObject({ ok: false, error: { code: "linked_row" } });
    expect(await f.dump()).toEqual(start);
    const done = value(await f.call("delete_transactions", { ids: ["t4"], unlink: true }));
    expect(await rowsOf(f, "SELECT * FROM payback_links")).toEqual([]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("tombstones bank feed rows, refuses missing rows", async () => {
    const f = await writeFixture();
    await f.db.prepare("UPDATE transactions SET id = 'plaid:t3' WHERE id = 't3'").run();
    const start = await f.dump();
    const done = value(await f.call("delete_transactions", { ids: ["plaid:t3"] }));
    const tomb = await f.db.prepare("SELECT * FROM removed_bank_rows").all();
    const was = { date: "2030-01-12", amount_cents: -5_000, description: "CORNER MARKET 01" };
    expect(tomb.results).toEqual([{ transaction_id: "plaid:t3", account_id: "a2", ...was }]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
    expect(await f.call("delete_transactions", { ids: ["nope"] })).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await f.dump()).toEqual(start);
  });

  it("needs a dry run over 100 rows", async () => {
    const f = await writeFixture();
    const rows = Array.from({ length: 101 }, (_, i) => ({
      id: `bulk${i}`,
      accountId: "a3",
      date: "2030-01-02",
      amountCents: -100,
      merchant: "Bulk",
      rawDescription: "BULK",
      categoryId: null,
      notes: "",
      pending: false,
      reviewed: false,
    }));
    await f.ledger.upsertTransactions(rows as never);
    const ids = rows.map((r) => r.id);
    expect(await f.call("delete_transactions", { ids })).toMatchObject({
      ok: false,
      error: { code: "dry_run_required" },
    });
    const dry = value(await f.call("delete_transactions", { ids, dry_run: true }));
    const done = value(
      await f.call("delete_transactions", { ids, preview_handle: dry.preview_handle }),
    );
    expect(done.rows_changed).toBe(101);
  });

  it("counts only the transactions in the summary", async () => {
    const f = await writeFixture();
    value(
      await f.call("link_transactions", {
        kind: "payback",
        action: "link",
        charge_id: "t6",
        payback_id: "t4",
      }),
    );
    const done = value(await f.call("delete_transactions", { ids: ["t4"], unlink: true }));
    expect(done.summary).toBe("Deleted 1 transaction");
    expect(done.rows_changed).toBe(2);
  });
});

describe("search_transactions include_closed", () => {
  const idsOf = (o: { ok: boolean; value?: unknown }) =>
    ((value(o as never) as { rows: { id: string }[] }).rows ?? []).map((r) => r.id);

  it("includes closed accounts by default and hides them with false", async () => {
    const f = await writeFixture();
    await f.db.prepare("UPDATE accounts SET closed_on = '2030-01-20' WHERE id = 'a3'").run();
    expect(idsOf(await f.call("search_transactions", {}))).toContain("t6");
    expect(idsOf(await f.call("search_transactions", { include_closed: true }))).toContain("t6");
    expect(idsOf(await f.call("search_transactions", { include_closed: false }))).not.toContain(
      "t6",
    );
    const named = { include_closed: false, account: ["Cash Box"] };
    expect(idsOf(await f.call("search_transactions", named))).toContain("t6");
  });
});

describe("split_transaction", () => {
  it("splits by category name, then undoes", async () => {
    const f = await writeFixture();
    const start = await f.dump();
    const lines = [{ category: "Household", amount_cents: -100 }, { category: null }];
    const done = value(await f.call("split_transaction", { id: "t1", lines }));
    const [row] = await rowsOf(f, "SELECT lines_json FROM transaction_splits");
    expect(JSON.parse(String(row?.lines_json))[0]).toEqual({ categoryId: "c2", amountCents: -100 });
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("changes a manual row's amount and refuses a bank row's", async () => {
    const f = await writeFixture();
    value(await f.call("split_transaction", { id: "t6", amount_cents: -777 }));
    expect(await rowsOf(f, "SELECT amount_cents FROM transactions WHERE id = 't6'")).toEqual([
      { amount_cents: -777 },
    ]);
    expect(await f.call("split_transaction", { id: "t3", amount_cents: -1 })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("drops the split when a manual amount flips sign, and undoes", async () => {
    const f = await writeFixture();
    value(
      await f.call("split_transaction", {
        id: "t6",
        lines: [{ category: "Household", amount_cents: -100 }, { category: null }],
      }),
    );
    const start = await f.dump();
    const done = value(await f.call("split_transaction", { id: "t6", amount_cents: 500 }));
    expect(await rowsOf(f, "SELECT * FROM transaction_splits")).toEqual([]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("refuses an opposite-sign line with difference_cents and a split hint", async () => {
    const f = await writeFixture();
    const refused = await f.call("split_transaction", {
      id: "t6",
      lines: [{ category: "Household", amount_cents: 500 }, { category: null }],
    });
    expect(refused).toMatchObject({
      ok: false,
      error: {
        code: "amount_mismatch",
        details: { difference_cents: expect.any(Number) },
        fix: expect.stringContaining("difference_cents"),
      },
    });
    expect(JSON.stringify(refused)).not.toContain("find_duplicates");
  });

  it("keeps the error short for a long category name", async () => {
    const f = await writeFixture();
    const refused = await f.call("split_transaction", {
      id: "t6",
      lines: [{ category: "x".repeat(5000), amount_cents: -100 }, { category: null }],
    });
    expect(refused).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect((refused as { error: { message: string } }).error.message.length).toBeLessThan(300);
  });

  it("shows the lines and their categories in search_transactions detailed", async () => {
    const f = await writeFixture();
    value(
      await f.call("split_transaction", {
        id: "t1",
        lines: [{ category: "Household", amount_cents: -100 }, { category: null }],
      }),
    );
    const found = value(
      await f.call("search_transactions", { ids: ["t1"], response_format: "detailed" }),
    ) as { rows: { splits?: { category_name: string | null; amount_cents: number }[] }[] };
    expect(found.rows[0]?.splits?.[0]).toMatchObject({
      category_name: "Household",
      amount_cents: -100,
    });
  });
});

describe("link_transactions validation", () => {
  const link = (f: WriteFixture, args: Record<string, unknown>) =>
    f.call("link_transactions", { action: "link", ...args });
  const refusedInput = { ok: false, error: { code: "invalid_input" } };

  it.each([
    ["a payback to itself", { kind: "payback", charge_id: "t6", payback_id: "t6" }],
    ["a transfer to itself", { kind: "transfer", out_id: "t1", in_id: "t1" }],
    ["a credit as the charge", { kind: "payback", charge_id: "t4", payback_id: "t5" }],
    ["a debit as the payback", { kind: "payback", charge_id: "t6", payback_id: "t3" }],
    ["an uncategorised charge", { kind: "payback", charge_id: "t1", payback_id: "t4" }],
  ])("refuses %s and writes nothing", async (_, args) => {
    const f = await writeFixture();
    const start = await f.dump();
    expect(await link(f, args)).toMatchObject(refusedInput);
    expect(await f.dump()).toEqual(start);
  });

  it("refuses a second link on the same payback unless replace is true", async () => {
    const f = await writeFixture();
    value(await link(f, { kind: "payback", charge_id: "t6", payback_id: "t4" }));
    const start = await f.dump();
    const again = { kind: "payback", charge_id: "t3", payback_id: "t4" };
    expect(await link(f, again)).toMatchObject(refusedInput);
    expect(await f.dump()).toEqual(start);
    value(await link(f, { ...again, replace: true }));
    expect(await rowsOf(f, "SELECT charge_id FROM payback_links")).toEqual([{ charge_id: "t3" }]);
  });
});

describe("update and delete by query on split rows", () => {
  const splitT3 = async (f: WriteFixture) => {
    const outcome = await f.ledger.run(splitTransaction, {
      id: "t3",
      account: "a2",
      lines: [{ category_id: "c2", amount_cents: -1_000 }, { category_id: "c2" }],
    });
    expect(outcome.ok).toBe(true);
    await f.db.batch([
      f.db.prepare("DELETE FROM change_rows"),
      f.db.prepare("DELETE FROM change_batches"),
    ]);
  };
  const notes = async (f: WriteFixture) =>
    (
      await rowsOf(f, "SELECT transaction_id AS id, notes FROM transaction_overrides ORDER BY 1")
    ).map((r) => r.id);

  it("updates by a line's category, not the parent's, and undoes exactly", async () => {
    const f = await writeFixture();
    await splitT3(f);
    const start = await f.dump();
    const parent = value(
      await f.call("update_transactions", {
        query: { category: ["Groceries"] },
        set: { notes: "p" },
      }),
    );
    expect(await notes(f)).not.toContain("t3");
    value(await f.call("undo_change", { change_id: parent.change_id }));
    expect(await f.dump()).toEqual(start);
    const line = value(
      await f.call("update_transactions", {
        query: { category: ["Household"] },
        set: { notes: "l" },
      }),
    );
    expect(await notes(f)).toEqual(["t3"]);
    value(await f.call("undo_change", { change_id: line.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("deletes by a line's amount and undoes exactly", async () => {
    const f = await writeFixture();
    await splitT3(f);
    const start = await f.dump();
    const gone = await f.call("delete_transactions", {
      query: { amount: { min_cents: 4_000, max_cents: 4_000 } },
    });
    expect(gone.ok).toBe(true);
    expect(await exists(f, "t3")).toBe(false);
    const redo = value(gone);
    value(await f.call("undo_change", { change_id: redo.change_id }));
    expect(await f.dump()).toEqual(start);
    const big = await f.call("delete_transactions", {
      query: { category: ["Groceries"], amount: { min_cents: 4_000 } },
    });
    expect(await exists(f, "t3")).toBe(true);
    expect(big).toMatchObject({ ok: false, error: { code: "not_found" } });
  });
});

describe("set_plan copy_last_month", () => {
  it("copies only the missing lines, reports both lists, and undoes exactly", async () => {
    const f = await writeFixture();
    await f.ledger.setBudgetLine("2030-01", "c2", 5_000);
    await f.ledger.setBudgetLine("2030-02", "c1", 7_000);
    await f.db.batch([
      f.db.prepare("DELETE FROM change_rows"),
      f.db.prepare("DELETE FROM change_batches"),
    ]);
    const start = await f.dump();
    const done = value(await f.call("set_plan", { month: "2030-02", copy_last_month: true }));
    expect(done.summary).toContain("Copied 1 line from last month (Household)");
    expect(done.summary).toContain("skipped 1 already planned (Groceries)");
    expect(
      await rowsOf(
        f,
        "SELECT category_id, planned_cents FROM budget_lines WHERE month = '2030-02' ORDER BY 1",
      ),
    ).toEqual([
      { category_id: "c1", planned_cents: 7_000 },
      { category_id: "c2", planned_cents: 5_000 },
    ]);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await f.dump()).toEqual(start);
  });

  it("says why when every line is already planned", async () => {
    const f = await writeFixture();
    await f.ledger.setBudgetLine("2030-02", "c1", 7_000);
    const start = await f.dump();
    const out = await f.call("set_plan", { month: "2030-02", copy_last_month: true });
    expect(out).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("already planned") },
    });
    expect(await f.dump()).toEqual(start);
  });
});

describe("category set on split rows", () => {
  const split = async (f: WriteFixture) => {
    await f.ledger.run(splitTransaction, {
      id: "t3",
      account: "a2",
      lines: [{ category_id: "c2", amount_cents: -1_000 }, { category_id: "c2" }],
    });
    await f.db.batch([
      f.db.prepare("DELETE FROM change_rows"),
      f.db.prepare("DELETE FROM change_batches"),
    ]);
  };

  it("refuses a query that only matches split rows, leaving data unchanged", async () => {
    const f = await writeFixture();
    await split(f);
    const start = await f.dump();
    const out = await f.call("update_transactions", {
      query: { category: ["Household"] },
      set: { category: "Groceries" },
    });
    expect(out).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("Skipped 1 split transaction (Bus Line)") },
    });
    expect(await f.dump()).toEqual(start);
  });

  it("skips split rows and still applies other fields and other rows", async () => {
    const f = await writeFixture();
    await split(f);
    const start = await f.dump();
    const out = value(
      await f.call("update_transactions", {
        ids: ["t3", "t1"],
        set: { category: "Household", notes: "n" },
      }),
    );
    expect(out.summary).toContain("Skipped 1 split transaction (Bus Line)");
    const t3 = await rowsOf(f, "SELECT * FROM transaction_overrides WHERE transaction_id = 't3'");
    expect(t3[0]).toMatchObject({ notes: "n", category_override: 0 });
    value(await f.call("undo_change", { change_id: out.change_id }));
    expect(await f.dump()).toEqual(start);
  });
});
