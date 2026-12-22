import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { changeLog } from "../../../db/changes/capture.ts";
import { byKey } from "../../../db/changes/index.ts";

const statement = {
  account: "a3",
  start: "2030-01-01",
  end: "2030-01-31",
  opening_cents: 10_000,
  closing_cents: 5_000,
  rows: [
    { date: "2030-01-05", amount_cents: -2_000, description: "Cafe Downtown" },
    { date: "2030-01-20", amount_cents: -3_000, description: "Book Shop" },
  ],
};

const count = async (db: D1Database, sql: string) =>
  (await db.prepare(sql).first<{ n: number }>())?.n ?? 0;

describe("import_statement", () => {
  it("adds new rows, skips ones the ledger holds and records the closing balance", async () => {
    const f = await writeFixture();
    const outcome = await f.call("import_statement", statement);
    expect(outcome).toMatchObject({
      ok: true,
      value: { summary: "Added 1 row, skipped 1 already in the ledger" },
    });
    expect(
      await count(f.db, "SELECT COUNT(*) AS n FROM transactions WHERE account_id = 'a3'"),
    ).toBe(2);
    expect(
      await f.db
        .prepare(
          "SELECT balance_cents FROM account_balances WHERE account_id = 'a3' AND date = '2030-01-31'",
        )
        .first("balance_cents"),
    ).toBe(5_000);
  });

  it("refuses a statement that does not tie out, with the difference and a hint", async () => {
    const f = await writeFixture();
    const rows = [...statement.rows, statement.rows[1]];
    expect(await f.call("import_statement", { ...statement, rows })).toEqual({
      ok: false,
      error: {
        code: "import_unbalanced",
        message: "opening plus rows does not equal closing",
        fix: "Check the rows against the statement, using difference_cents and hints",
        details: {
          difference_cents: 3_000,
          hints: [{ kind: "duplicate-row", description: "Book Shop" }],
        },
      },
    });
  });

  it("refuses an account with a live bank feed", async () => {
    const f = await writeFixture();
    expect(await f.call("import_statement", { ...statement, account: "Card" })).toMatchObject({
      ok: false,
      error: { code: "import_has_feed" },
    });
  });

  it("refuses rows outside the statement period", async () => {
    const f = await writeFixture();
    const rows = [{ date: "2030-02-02", amount_cents: -5_000, description: "Late" }];
    expect(await f.call("import_statement", { ...statement, rows })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("ties a card statement printed as amounts owed", async () => {
    const f = await writeFixture();
    const card = {
      ...statement,
      account: "a4",
      opening_cents: 1_000,
      closing_cents: 4_000,
      owed: true,
      rows: [{ date: "2030-01-09", amount_cents: -3_000, description: "Charge" }],
    };
    expect((await f.call("import_statement", card)).ok).toBe(true);
    expect(
      await f.db
        .prepare("SELECT balance_cents FROM account_balances WHERE account_id = 'a4'")
        .first("balance_cents"),
    ).toBe(-4_000);
  });

  it("undo removes the rows, the balance and the import record", async () => {
    const f = await writeFixture();
    const done = await f.call("import_statement", statement);
    const id = done.ok ? done.value.change_id : null;
    expect((await f.call("undo_change", { change_id: id })).ok).toBe(true);
    expect(
      await count(f.db, "SELECT COUNT(*) AS n FROM transactions WHERE account_id = 'a3'"),
    ).toBe(1);
    expect(await count(f.db, "SELECT COUNT(*) AS n FROM account_balances")).toBe(0);
    expect(await count(f.db, "SELECT COUNT(*) AS n FROM statement_imports")).toBe(0);
  });

  it("writes nothing when a re-import adds no rows", async () => {
    const f = await writeFixture();
    expect((await f.call("import_statement", statement)).ok).toBe(true);
    const before = await f.dump();
    const again = await f.call("import_statement", statement);
    expect(again).toMatchObject({
      ok: true,
      value: {
        change_id: null,
        rows_changed: 0,
        summary: "No new rows, 2 rows already in the ledger",
      },
    });
    expect(await f.dump()).toEqual(before);
    expect(await count(f.db, "SELECT COUNT(*) AS n FROM statement_imports")).toBe(1);
  });

  const balanceOf = (f: { db: D1Database }, id: string) =>
    f.db.prepare("SELECT balance_cents FROM accounts WHERE id = ?").bind(id).first("balance_cents");

  it("sets the account balance from the newest statement, and undo restores it", async () => {
    const f = await writeFixture();
    const start = await balanceOf(f, "a3");
    expect(start).not.toBe(5_000);
    const done = await f.call("import_statement", statement);
    expect(await balanceOf(f, "a3")).toBe(5_000);
    expect(done.ok && done.value.rows.some((r) => r.field === "balance_cents")).toBe(true);
    const id = done.ok ? done.value.change_id : null;
    expect((await f.call("undo_change", { change_id: id })).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(start);
  });

  const syncedToday = (db: D1Database) =>
    db
      .prepare(
        "INSERT INTO account_balances (account_id, date, balance_cents) VALUES ('a3', '2030-02-01', 7700)",
      )
      .run();

  // A sync writes a balance row dated today for every open account.
  it("sets the balance although a sync has written a later balance row", async () => {
    const f = await writeFixture();
    await syncedToday(f.db);
    expect((await f.call("import_statement", statement)).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(5_000);
  });

  it("leaves the account balance alone for an older statement", async () => {
    const f = await writeFixture();
    expect((await f.call("import_statement", statement)).ok).toBe(true);
    const older = {
      ...statement,
      start: "2029-12-01",
      end: "2029-12-31",
      closing_cents: 9_000,
      rows: [{ date: "2029-12-15", amount_cents: -1_000, description: "Grocer" }],
    };
    expect((await f.call("import_statement", older)).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(5_000);
  });

  const typeBalance = async (f: { db: D1Database }, at: string) => {
    const log = changeLog(f.db, { kind: "user" }, () => at);
    await log.write(
      [byKey("accounts", "a3")],
      [f.db.prepare("UPDATE accounts SET balance_cents = 1234 WHERE id = 'a3'")],
    );
  };

  it.each([
    ["2030-02-01T12:00:00Z", 1_234],
    ["2030-01-31T12:00:00Z", 5_000],
  ])("with a balance typed at %s the statement leaves %i", async (at, expected) => {
    const f = await writeFixture();
    await typeBalance(f, at);
    expect((await f.call("import_statement", statement)).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(expected);
  });

  it("does not take an undone import for a typed balance", async () => {
    const f = await writeFixture();
    const done = await f.call("import_statement", statement);
    const id = done.ok ? done.value.change_id : null;
    expect((await f.call("undo_change", { change_id: id })).ok).toBe(true);
    expect((await f.call("import_statement", statement)).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(5_000);
  });

  // The change log dates a tool's batch by the real clock, so these periods are in the past.
  it("does not take an earlier import for a typed balance", async () => {
    const f = await writeFixture();
    const month = (end: string, opening_cents: number, closing_cents: number) => ({
      account: "a3",
      start: `${end.slice(0, 7)}-01`,
      end,
      opening_cents,
      closing_cents,
      rows: [{ date: end, amount_cents: closing_cents - opening_cents, description: "Grocer" }],
    });
    expect((await f.call("import_statement", month("2025-01-31", 6_000, 5_000))).ok).toBe(true);
    expect((await f.call("import_statement", month("2025-02-28", 5_000, 4_000))).ok).toBe(true);
    expect(await balanceOf(f, "a3")).toBe(4_000);
  });

  // Every run builds new ids, so only the stored content says a line was removed.
  describe("a line whose row was merged away or deleted", () => {
    const line = { date: "2030-01-05", amount_cents: -700, description: "SQ 4417 XK" };
    const one = { ...statement, closing_cents: 9_300, rows: [line] };
    const two = { ...statement, closing_cents: 8_600, rows: [line, line] };
    const added = async (input: typeof statement) => {
      const f = await writeFixture();
      await f.ledger.upsertTransactions([
        makeTransaction({
          id: "monarch:k",
          accountId: "a3",
          date: line.date,
          amountCents: line.amount_cents,
          merchant: "Juniper Cafe",
          rawDescription: "Juniper Cafe",
        }),
      ]);
      expect((await f.call("import_statement", input)).ok).toBe(true);
      const { results } = await f.db
        .prepare("SELECT id FROM transactions WHERE id LIKE 'import:%' ORDER BY id")
        .all<{ id: string }>();
      return { f, ids: results.map((r) => r.id) };
    };
    const rows = (f: { db: D1Database }) =>
      count(f.db, "SELECT COUNT(*) AS n FROM transactions WHERE id LIKE 'import:%'");
    const remove = {
      merged: {
        tool: "merge_transactions",
        args: (id: string | undefined) => ({ pairs: [{ keep_id: "monarch:k", remove_id: id }] }),
      },
      deleted: {
        tool: "delete_transactions",
        args: (id: string | undefined) => ({ ids: [id] }),
      },
    };

    it.each(["merged", "deleted"] as const)("stays gone once %s, until undo", async (how) => {
      const { f, ids } = await added(one);
      const done = await f.call(remove[how].tool, remove[how].args(ids[0]));
      expect(await f.call("import_statement", one)).toMatchObject({
        ok: true,
        value: { summary: "No new rows, 1 row removed earlier" },
      });
      expect(await rows(f)).toBe(0);
      const change_id = done.ok ? done.value.change_id : null;
      expect((await f.call("undo_change", { change_id })).ok).toBe(true);
      expect(await count(f.db, "SELECT COUNT(*) AS n FROM removed_bank_rows")).toBe(0);
      // The row is back; delete it by hand from the table to show the line imports again.
      await f.db.prepare("DELETE FROM transactions WHERE id LIKE 'import:%'").run();
      expect((await f.call("import_statement", one)).ok).toBe(true);
      expect(await rows(f)).toBe(1);
    });

    it("counts two equal charges on one day as two", async () => {
      const { f, ids } = await added(two);
      expect(ids).toHaveLength(2);
      await f.call("delete_transactions", { ids: [ids[0]] });
      expect((await f.call("import_statement", two)).ok).toBe(true);
      expect(await rows(f)).toBe(1);
      const three = { ...two, closing_cents: 7_900, rows: [line, line, line] };
      expect(await f.call("import_statement", three)).toMatchObject({
        value: { summary: "Added 1 row, skipped 1 already in the ledger, 1 removed earlier" },
      });
      expect(await rows(f)).toBe(2);
    });

    it("leaves other accounts alone", async () => {
      const { f, ids } = await added(one);
      await f.call("delete_transactions", { ids });
      expect((await f.call("import_statement", { ...one, account: "a4" })).ok).toBe(true);
      expect(await rows(f)).toBe(1);
    });

    it.each(["", "Juniper ".repeat(80)])(
      "still imports after removing a row named %j",
      async (name) => {
        const { f, ids } = await added(one);
        await f.db
          .prepare("UPDATE transactions SET raw_description = ? WHERE id = ?")
          .bind(name, ids[0])
          .run();
        await f.call("delete_transactions", { ids });
        expect(await f.call("import_statement", one)).toMatchObject({ ok: true });
      },
    );

    it("still names a month with no lines", async () => {
      const f = await writeFixture();
      const quiet = { ...statement, closing_cents: statement.opening_cents, rows: [] };
      expect(await f.call("import_statement", quiet)).toMatchObject({
        value: { summary: "No new rows, 0 rows already in the ledger" },
      });
    });
  });
});
