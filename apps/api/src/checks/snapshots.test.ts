import { deleteTransactions, mergeTransactions } from "@finances/core";
import { describe, expect, it, vi } from "vitest";
import { makeAccount, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";

const DAY = "2030-03-01";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db, () => `${DAY}T12:00:00Z`);
  await ledger.upsertAccounts([
    makeAccount({
      id: "plaid:chk",
      externalId: "plaid:chk",
      source: "plaid",
      balanceCents: 90_000,
    }),
    makeAccount({ id: "plaid:inv", externalId: "plaid:inv", source: "plaid", type: "investment" }),
    makeAccount({ id: "linked", externalId: "linked", source: "monarch" }),
    makeAccount({ id: "manual", externalId: "manual", source: "manual" }),
  ]);
  await db
    .prepare(
      "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('plaid:x', 'i1', 'linked', ?)",
    )
    .bind(DAY)
    .run();
  const row = (id: string, amountCents: number, over = {}) =>
    makeTransaction({
      id,
      accountId: "plaid:chk",
      date: DAY,
      amountCents,
      categoryId: null,
      ...over,
    });
  await ledger.upsertTransactions([
    row("plaid:a", -500),
    row("plaid:b", -500),
    row("plaid:p", -200, { pending: true }),
    row("monarch:a", -500),
    row("manual-1", -900),
  ]);
  const record = () =>
    ledger.recordBalances(
      ["plaid:chk", "plaid:inv", "linked", "manual"].map((accountId) => ({
        accountId,
        date: DAY,
        balanceCents: 90_000,
      })),
    );
  const stored = async () =>
    (
      await db
        .prepare("SELECT * FROM check_snapshots ORDER BY account_id DESC")
        .all<Record<string, unknown>>()
    ).results;
  return { db, ledger, record, stored };
};

const checking = {
  account_id: "plaid:chk",
  date: DAY,
  balance_cents: 90_000,
  posted_cents: -1_000,
  pending_cents: -200,
};

describe("check snapshots", () => {
  it("sums bank rows only, for open bank fed accounts", async () => {
    const { record, stored } = await setup();
    await record();
    expect(await stored()).toMatchObject([checking, { account_id: "linked", posted_cents: 0 }]);
  });

  it("keeps the sums when a person removes a bank row or an imported copy", async () => {
    const { ledger, record, stored } = await setup();
    await ledger.run(deleteTransactions, { ids: ["plaid:a", "monarch:a", "manual-1"] });
    await record();
    expect((await stored())[0]).toEqual(checking);
  });

  it.each(["monarch:a", "plaid:b"])("keeps the sums when %s is merged away", async (removeId) => {
    const { ledger, record, stored } = await setup();
    const outcome = await ledger.run(mergeTransactions, {
      pairs: [{ keep_id: "plaid:a", remove_id: removeId }],
      pair_ids: [],
      link_ids: [],
    });
    expect(outcome.ok).toBe(true);
    await record();
    expect((await stored())[0]).toEqual(checking);
  });

  const raw = (db: D1Database, id: string, amount: number, pending: boolean) =>
    db
      .prepare(
        "INSERT INTO plaid_raw_transactions (transaction_id, json, updated_at) VALUES (?, ?, ?)",
      )
      .bind(id, JSON.stringify({ amount, pending }), DAY)
      .run();

  it("counts a removed pending charge as pending, never as posted", async () => {
    const { db, ledger, record, stored } = await setup();
    await raw(db, "plaid:p", 2, true);
    await ledger.run(deleteTransactions, { ids: ["plaid:p"] });
    await record();
    expect((await stored())[0]).toEqual(checking);
  });

  it("counts the posted row the ledger refused after its pending charge was removed", async () => {
    const { db, record, stored } = await setup();
    await db
      .prepare(
        "INSERT INTO removed_bank_rows (transaction_id, account_id) VALUES ('plaid:q', 'plaid:chk')",
      )
      .run();
    await raw(db, "plaid:q", 24.1, false);
    await record();
    expect((await stored())[0]).toEqual({ ...checking, posted_cents: -3_410 });
  });

  it("does not add back a row that only moved to another account", async () => {
    const { db, record, stored } = await setup();
    await db
      .prepare(
        "INSERT INTO removed_bank_rows (transaction_id, account_id) VALUES ('plaid:a', 'linked')",
      )
      .run();
    await raw(db, "plaid:a", 5, false);
    await record();
    expect((await stored())[1]).toMatchObject({ account_id: "linked", posted_cents: 0 });
  });

  it("replaces the day's snapshot on the next run", async () => {
    const { db, record, stored } = await setup();
    await record();
    await db.prepare("UPDATE accounts SET balance_cents = 80000 WHERE id = 'plaid:chk'").run();
    await record();
    expect(await stored()).toHaveLength(2);
    expect((await stored())[0]).toEqual({ ...checking, balance_cents: 80_000 });
  });

  it("never fails the sync when a snapshot cannot be written", async () => {
    const { db, record } = await setup();
    await db.prepare("DROP TABLE check_snapshots").run();
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await record();
    expect(error).toHaveBeenCalledWith("check snapshot failed", expect.anything());
    expect(
      await db.prepare("SELECT COUNT(*) AS n FROM account_balances").first("n"),
    ).toBeGreaterThan(0);
    error.mockRestore();
  });
});
