import { describe, expect, it } from "vitest";
import { removeTransactions } from "./remove-transactions.ts";

const row = (id: string, amount_cents: number) => ({ id, account_id: "a1", amount_cents });

describe("removeTransactions", () => {
  it("deletes the row, its details and its links, and skips missing rows", () => {
    const rows = [
      row("p", -5_000),
      null,
      { transaction_id: "p", notes: "x" },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      { id: "l1", charge_id: "p", payback_id: "b" },
    ];
    const planned = removeTransactions.plan(
      rows,
      { ids: ["p", "gone"], pair_ids: [], link_ids: ["l1"] },
      "t",
    );
    expect(planned.ok && planned.plan.ops).toEqual([
      { kind: "delete", table: "payback_links", key: { id: "l1" } },
      { kind: "delete", table: "transaction_overrides", key: { transaction_id: "p" } },
      { kind: "delete", table: "transactions", key: { id: "p" } },
    ]);
  });
});
