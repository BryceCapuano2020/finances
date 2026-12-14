import { describe, expect, it } from "vitest";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";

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
      value: { summary: "Added 1 rows, skipped 1 already in the ledger" },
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
});
