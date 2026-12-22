import { describe, expect, it } from "vitest";
import { makeAccount, makeTransaction } from "../../../../test/builders.ts";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import type { Outcome } from "../../contract.ts";

const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value;
};

const history = [
  makeTransaction({
    id: "monarch:r",
    accountId: "card",
    date: "2030-01-05",
    amountCents: -1_234,
    merchant: "Juniper Cafe",
    tagIds: [],
  }),
];

const setup = async () => {
  const f = await writeFixture();
  await f.ledger.upsertAccounts([makeAccount({ id: "card", name: "J", externalId: "x-card" })]);
  await f.ledger.upsertTransactions(history);
  const count = async (table: string, column: string) =>
    (
      await f.db
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = 'monarch:r'`)
        .first<{ n: number }>()
    )?.n;
  return {
    f,
    log: async () =>
      (
        value(await f.call("list_changes", {})) as unknown as {
          rows: { summary: string; rows_count: number }[];
        }
      ).rows[0],
    remove: async () => value(await f.call("delete_transactions", { ids: ["monarch:r"] })),
    undo: async (change_id: string | null | undefined) =>
      value(await f.call("undo_change", { change_id })),
    importAgain: (merchant = "Juniper Cafe") =>
      f.ledger.upsertTransactions(history.map((r) => ({ ...r, merchant }))),
    rows: () => count("transactions", "id"),
    tombstones: () => count("removed_bank_rows", "transaction_id"),
  };
};

describe("deleting an imported row", () => {
  it("stays gone when the history is imported again", async () => {
    const t = await setup();
    await t.remove();
    await t.importAgain();
    expect(await t.rows()).toBe(0);
  });

  it("counts as one row in the reply and the log", async () => {
    const t = await setup();
    expect((await t.remove()).rows_changed).toBe(1);
    expect(await t.log()).toMatchObject({ rows_count: 1 });
  });

  it("leaves no tombstone when redoing the delete skips an edited row", async () => {
    const t = await setup();
    const undone = await t.undo((await t.remove()).change_id);
    await t.importAgain("Juniper Bar");
    await t.f.call("undo_change", { change_id: undone.change_id });
    expect(await t.rows()).toBe(1);
    expect(await t.tombstones()).toBe(0);
  });

  it("previews only the rows being deleted", async () => {
    const t = await setup();
    const dry = value(await t.f.call("delete_transactions", { ids: ["monarch:r"], dry_run: true }));
    expect(dry.rows.map((r) => r.entity_id)).toEqual(["monarch:r"]);
  });

  it("counts one row in a run and on a retry", async () => {
    const t = await setup();
    value(await t.f.call("start_run", { run_id: "r1", name: "Tidy" }));
    const args = { ids: ["monarch:r"], run_id: "r1", idempotency_key: "k1" };
    value(await t.f.call("delete_transactions", args));
    expect(value(await t.f.call("delete_transactions", args)).rows_changed).toBe(1);
    expect(value(await t.f.call("get_run", { run_id: "r1" }))).toMatchObject({ rows_changed: 1 });
  });

  it("comes back on undo, once", async () => {
    const t = await setup();
    const done = await t.remove();
    await t.undo(done.change_id);
    expect(await t.tombstones()).toBe(0);
    expect(await t.rows()).toBe(1);
    await t.importAgain();
    expect(await t.rows()).toBe(1);
  });

  it("stays gone when deleted again after an undo", async () => {
    const t = await setup();
    await t.undo((await t.remove()).change_id);
    await t.remove();
    await t.importAgain();
    expect(await t.rows()).toBe(0);
    expect(await t.tombstones()).toBe(1);
  });
});
