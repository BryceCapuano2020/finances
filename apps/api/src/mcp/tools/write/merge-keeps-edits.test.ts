import { OVERRIDE_COLUMNS } from "@finances/core";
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
  await f.ledger.upsertAccounts([
    makeAccount({ id: "card", name: "Juniper", externalId: "x-card" }),
  ]);
  await f.ledger.upsertTransactions([
    ...history,
    makeTransaction({
      id: "plaid:k",
      accountId: "card",
      date: "2030-01-05",
      amountCents: -1_234,
      merchant: "POS 5521",
    }),
  ]);
  return f;
};

const merge = { pairs: [{ keep_id: "plaid:k", remove_id: "monarch:r" }] };

const count = async (f: Awaited<ReturnType<typeof setup>>, table: string, column: string) =>
  (
    await f.db
      .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = 'monarch:r'`)
      .first<{ n: number }>()
  )?.n;

describe("merging an imported row", () => {
  it("handles every column of transaction_overrides", async () => {
    const f = await writeFixture();
    const columns = await f.db
      .prepare("SELECT name FROM pragma_table_info('transaction_overrides')")
      .all<{ name: string }>();
    expect(columns.results.map((c) => c.name).sort()).toEqual([...OVERRIDE_COLUMNS].sort());
  });

  it("stays gone when the history is imported again, until undo", async () => {
    const f = await setup();
    const done = value(await f.call("merge_transactions", merge));
    await f.ledger.upsertTransactions(history);
    expect(await count(f, "transactions", "id")).toBe(0);
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await count(f, "removed_bank_rows", "transaction_id")).toBe(0);
    await f.ledger.upsertTransactions(history);
    expect(await count(f, "transactions", "id")).toBe(1);
  });

  it("brings the row back on undo after a later edit of the kept row", async () => {
    const f = await setup();
    await f.ledger.setOverride("monarch:r", { notes: "old note" });
    const done = value(await f.call("merge_transactions", merge));
    await f.ledger.setOverride("plaid:k", { notes: "later" });
    value(await f.call("undo_change", { change_id: done.change_id }));
    expect(await count(f, "transactions", "id")).toBe(1);
    expect(await count(f, "removed_bank_rows", "transaction_id")).toBe(0);
  });

  for (const [table, from, to] of [
    ["payback_links", "charge_id", "payback_id"],
    ["transfer_pairs", "out_id", "in_id"],
  ]) {
    it(`undoes a merge that confirmed a suggested row in ${table}`, async () => {
      const f = await setup();
      await f.ledger.upsertTransactions([
        makeTransaction({ id: "plaid:p", accountId: "card", amountCents: 1_234 }),
      ]);
      await f.db.batch(
        [
          ["kept", "plaid:k", 0],
          ["gone", "monarch:r", 1],
        ].map(([id, end, confirmed]) =>
          f.db
            .prepare(
              `INSERT INTO ${table} (id, ${from}, ${to}, confirmed) VALUES (?, ?, 'plaid:p', ?)`,
            )
            .bind(id, end, confirmed),
        ),
      );
      const links = async () =>
        (await f.db.prepare(`SELECT ${from}, confirmed FROM ${table} ORDER BY id`).all()).results;
      const before = await links();
      const done = value(await f.call("merge_transactions", merge));
      expect(await links()).toEqual([{ [from as string]: "plaid:k", confirmed: 1 }]);
      value(await f.call("undo_change", { change_id: done.change_id }));
      expect(await links()).toEqual(before);
    });
  }

  it("lists what find_duplicates will carry", async () => {
    const f = await setup();
    await f.db.batch([
      f.db.prepare(
        "INSERT INTO transaction_overrides (transaction_id, count_as_spending, merchant, date, updated_at) VALUES ('monarch:r', 0, 'Juniper Cafe', '2030-01-04', '2030-01-06')",
      ),
      f.db.prepare(
        "INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('monarch:r', '[]')",
      ),
    ]);
    const found = value(await f.call("find_duplicates", { account: "card" })) as unknown as {
      pairs: { carries: string[] }[];
    };
    expect(found.pairs[0]?.carries).toEqual(
      expect.arrayContaining(["count_as_spending", "merchant", "date", "split"]),
    );
  });
});
