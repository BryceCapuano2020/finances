import { splitTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { dump } from "../../test/changes/fixture.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Household" })]);
  const tag = await ledger.createTag("Trip");
  return { db, ledger, tag };
};

const rows = async (db: D1Database, table: string) =>
  (await db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all<Record<string, unknown>>()).results;

const lines = [{ category_id: "c1", amount_cents: -1_000 }, { category_id: "c2" }];

describe("legacy carryOverrides and removeTransactions", () => {
  it("carries splits, flags and tags to the posted row", async () => {
    const { db, ledger, tag } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "pend", amountCents: -5_000, pending: true }),
      makeTransaction({ id: "posted", amountCents: -5_000 }),
    ]);
    await ledger.run(splitTransaction, { id: "pend", account: "a1", lines });
    await ledger.setTransactionTags("pend", [tag.id]);
    await db
      .prepare(
        "INSERT INTO transaction_flags (transaction_id, reason) VALUES ('pend', 'unmatched')",
      )
      .run();
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    await ledger.removeTransactions(["pend"]);
    const posted = await ledger.transactionById("posted");
    expect(posted?.splits).toEqual([
      { categoryId: "c1", amountCents: -1_000 },
      { categoryId: "c2", amountCents: -4_000 },
    ]);
    expect(posted?.tagIds).toEqual([tag.id]);
    expect(await rows(db, "transaction_flags")).toEqual([
      { transaction_id: "posted", reason: "unmatched" },
    ]);
    expect((await rows(db, "transaction_splits")).map((r) => r.transaction_id)).toEqual(["posted"]);
    expect((await rows(db, "transaction_tags")).map((r) => r.transaction_id)).toEqual(["posted"]);
  });

  it("rescales a split when the posted amount differs and keeps the lines summing to it", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "pend", amountCents: -5_000, pending: true }),
      makeTransaction({ id: "posted", amountCents: -6_000 }),
    ]);
    await ledger.run(splitTransaction, { id: "pend", account: "a1", lines });
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    const sum = (await ledger.transactionById("posted"))?.splits?.reduce(
      (n, l) => n + l.amountCents,
      0,
    );
    expect(sum).toBe(-6_000);
  });

  it("never replaces what the posted row already has", async () => {
    const { db, ledger } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "pend", amountCents: -5_000 }),
      makeTransaction({ id: "posted", amountCents: -5_000 }),
    ]);
    await ledger.run(splitTransaction, { id: "pend", account: "a1", lines });
    await ledger.run(splitTransaction, {
      id: "posted",
      account: "a1",
      lines: [{ category_id: "c2", amount_cents: -2_000 }, { category_id: "c1" }],
    });
    const before = await rows(db, "transaction_splits");
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    expect(
      (await rows(db, "transaction_splits")).find((r) => r.transaction_id === "posted"),
    ).toEqual(before.find((r) => r.transaction_id === "posted"));
  });

  it("removes a row's overrides, tags, flags and splits with it", async () => {
    const { db, ledger, tag } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", amountCents: -5_000 }),
      makeTransaction({ id: "t2", amountCents: -500 }),
    ]);
    await ledger.run(splitTransaction, { id: "t1", account: "a1", lines });
    await ledger.setOverride("t1", { notes: "x" });
    await ledger.setTransactionTags("t1", [tag.id]);
    await db
      .prepare("INSERT INTO transaction_flags (transaction_id, reason) VALUES ('t1', 'unmatched')")
      .run();
    await ledger.removeTransactions(["t1"]);
    for (const table of [
      "transactions",
      "transaction_overrides",
      "transaction_tags",
      "transaction_flags",
      "transaction_splits",
    ])
      expect(JSON.stringify(await rows(db, table))).not.toContain('"t1"');
    expect((await ledger.transactionById("t2"))?.id).toBe("t2");
  });

  it("logs the carry and the removal so undoing both restores every row", async () => {
    const { db, ledger, tag } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "pend", amountCents: -5_000, pending: true }),
      makeTransaction({ id: "posted", amountCents: -6_000 }),
      makeTransaction({ id: "back", amountCents: 2_500 }),
    ]);
    await ledger.run(splitTransaction, { id: "pend", account: "a1", lines });
    await ledger.setOverride("pend", { notes: "x" });
    await ledger.setTransactionTags("pend", [tag.id]);
    await db.batch([
      db.prepare(
        "INSERT INTO transaction_flags (transaction_id, reason) VALUES ('pend', 'unmatched')",
      ),
      db.prepare(
        "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES ('l1', 'pend', 'back', 1)",
      ),
    ]);
    const before = await dump(db);
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    await ledger.removeTransactions(["pend"]);
    expect(await rows(db, "payback_links")).toEqual([
      expect.objectContaining({ id: "l1", charge_id: "posted" }),
    ]);
    const [removed, carried] = (await ledger.changes(null, 2)).batches;
    expect((await ledger.undoChange(removed?.id ?? "", false)).kind).toBe("done");
    expect((await ledger.undoChange(carried?.id ?? "", false)).kind).toBe("done");
    expect(await dump(db)).toEqual(before);
  });
});
