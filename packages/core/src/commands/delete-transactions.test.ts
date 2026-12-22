import { describe, expect, it } from "vitest";
import { deleteTransactions } from "./delete-transactions.ts";

const content = { date: "2030-01-05", amount_cents: -700 };
const kept = { ...content, description: "" };

const rowsFor = (ids: string[], accounts: string[] = []) => {
  const txs = ids.map((id, i) => ({ id, account_id: accounts[i] ?? "a1", ...content }));
  return [...txs, ...[1, 2, 3, 4].flatMap(() => ids.map(() => null))];
};

describe("deleteTransactions", () => {
  it("is destructive and parses ids", () => {
    expect(deleteTransactions.destructive).toBe(true);
    expect(deleteTransactions.parse({ ids: ["t1", "t1"] })).toMatchObject({
      ok: true,
      value: { ids: ["t1"] },
    });
    expect(deleteTransactions.parse({ ids: [] }).ok).toBe(false);
    expect(deleteTransactions.parse({}).ok).toBe(false);
  });

  it("deletes the state rows before the transaction", () => {
    const rows = [
      { id: "t1", account_id: "a1" },
      { transaction_id: "t1", notes: "x" },
      { tag_ids: ["g1"] },
      { transaction_id: "t1", reason: "unmatched" },
    ];
    const planned = deleteTransactions.plan(rows, { ids: ["t1"] }, "now");
    expect(planned.ok && planned.plan.ops.map((o) => o.table)).toEqual([
      "transaction_overrides",
      "transaction_tags",
      "transaction_flags",
      "removed_bank_rows",
      "transactions",
    ]);
  });

  it("names missing rows", () => {
    expect(deleteTransactions.plan([null, null, null, null], { ids: ["t9"] }, "now")).toEqual({
      ok: false,
      code: "not_found",
      message: "transactions not found: t9",
    });
  });

  it("tombstones every row so a sync or an import cannot bring it back", () => {
    const planned = deleteTransactions.plan(
      rowsFor(["plaid:1", "t2"], ["a1", "a2"]),
      { ids: ["plaid:1", "t2"] },
      "now",
    );
    expect(planned.ok && planned.plan.ops).toContainEqual({
      kind: "upsert",
      table: "removed_bank_rows",
      key: { transaction_id: "plaid:1" },
      values: { account_id: "a1", ...kept },
    });
    expect(planned.ok && planned.plan.ops).toContainEqual({
      kind: "upsert",
      table: "removed_bank_rows",
      key: { transaction_id: "t2" },
      values: { account_id: "a2", ...kept },
    });
  });

  it("refuses linked rows unless unlink is set, then deletes the links first", () => {
    const rows = [...rowsFor(["t1"]), { id: "p1", out_id: "t1", in_id: "t2", dismissed: 0 }];
    const input = { ids: ["t1"], pair_ids: ["p1"] };
    expect(deleteTransactions.plan(rows, input, "now")).toMatchObject({
      ok: false,
      code: "linked_row",
    });
    const planned = deleteTransactions.plan(rows, { ...input, unlink: true }, "now");
    expect(planned.ok && planned.plan.ops).toEqual([
      { kind: "delete", table: "transfer_pairs", key: { id: "p1" } },
      {
        kind: "upsert",
        table: "removed_bank_rows",
        key: { transaction_id: "t1" },
        values: { account_id: "a1", ...kept },
      },
      { kind: "delete", table: "transactions", key: { id: "t1" } },
    ]);
  });

  it("deletes dismissed links without asking", () => {
    const rows = [
      ...rowsFor(["t1"]),
      { id: "l1", charge_id: "t1", payback_id: "t2", dismissed: 1 },
    ];
    const planned = deleteTransactions.plan(rows, { ids: ["t1"], link_ids: ["l1"] }, "now");
    expect(planned.ok && planned.plan.ops[0]).toEqual({
      kind: "delete",
      table: "payback_links",
      key: { id: "l1" },
    });
  });
});
