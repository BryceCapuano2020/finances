import { describe, expect, it } from "vitest";
import { applyRule } from "../categorize/index.ts";
import type { ChangeRecord } from "../changes/types.ts";
import { recategorizeTransactions } from "../commands/recategorize-transactions.ts";
import type { Rule, Transaction } from "../domain.ts";
import { tx, withSnapshot } from "../insights/testkit.ts";
import { listedRows } from "./listed.ts";

const rule: Rule = {
  id: "r1",
  criteria: { statementContains: "HOLD" },
  actions: { setMerchant: "Corner" },
};

/** The row as the store keeps it after the rule runs over it. */
const ruled = (t: Transaction): Transaction => {
  const [after] = applyRule({ categories: [], rules: [rule], transactions: [t] }, rule);
  if (!after) return t;
  const stored = { account_id: t.accountId, merchant: t.merchant, category_id: t.categoryId };
  const planned = recategorizeTransactions.plan(
    [stored, null, null],
    [{ id: t.id, categoryId: after.categoryId, merchant: after.merchant }],
    "2030-01-01T00:00:00Z",
  );
  if (!planned.ok) throw new Error(planned.message);
  const op = planned.plan.ops[0];
  if (op?.kind !== "upsert") throw new Error("no write");
  const { merchant, bank_merchant } = op.values as { merchant: string; bank_merchant: string };
  return { ...t, merchant, bankMerchant: bank_merchant };
};

const row = (id: string, rawDescription: string, over: Partial<Transaction> = {}) =>
  tx({ id, rawDescription, merchant: "Corner Market", amountCents: -2400, ...over });

describe("a pending charge and its posted row under a rename rule", () => {
  const rename = (row: ChangeRecord, merchant: string): ChangeRecord => {
    const planned = recategorizeTransactions.plan(
      [row, null, null],
      [{ id: "t1", categoryId: null, merchant }],
      "2030-01-01T00:00:00Z",
    );
    if (!planned.ok || planned.plan.ops[0]?.kind !== "upsert") throw new Error("no write");
    return planned.plan.ops[0].values as ChangeRecord;
  };

  it("keeps the first bank name, and drops it when a rename goes back to it", () => {
    const once = rename({ merchant: "Corner Market", category_id: null }, "Corner");
    const twice = rename(once, "Shop");
    expect(twice.bank_merchant).toBe("Corner Market");
    expect(rename(twice, "Corner Market").bank_merchant).toBeNull();
  });

  it("counts once when rules give two bank names the same one", () => {
    const pending = row("p", "A", { pending: true, date: "2026-12-08", bankMerchant: "SQ CORNER" });
    const posted = row("q", "B", { date: "2026-12-09", bankMerchant: "Corner Market" });
    const rows = [pending, posted].map((t) => ({ ...t, merchant: "Corner" }));
    const listed = listedRows(withSnapshot({ transactions: rows }), rows);
    expect(listed.map((t) => t.id)).toEqual(["q"]);
  });

  it.each([
    ["the pending row", "CORNER HOLD", "CORNER MARKET"],
    ["the posted row", "CORNER MARKET", "CORNER HOLD"],
    ["both", "CORNER HOLD", "CORNER HOLD 2"],
    ["neither", "CORNER MARKET", "CORNER MARKET"],
  ])("counts once when the rule hits %s, run before or after posting", (_, held, settled) => {
    const pending = row("p", held, { pending: true, date: "2026-12-08" });
    const posted = row("q", settled, { date: "2026-12-09" });
    for (const rows of [
      [ruled(pending), ruled(posted)],
      [ruled(pending), posted],
      [pending, ruled(posted)],
    ]) {
      const listed = listedRows(withSnapshot({ transactions: rows }), rows);
      expect(listed.map((t) => t.id)).toEqual(["q"]);
    }
  });
});
