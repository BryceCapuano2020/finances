import { describe, expect, it } from "vitest";
import type { ChangeRecord } from "../changes/types.ts";
import { updateTransaction } from "./update-transaction.ts";
import { updateTransactions } from "./update-transactions.ts";

const NOW = "2030-01-01T00:00:00Z";
const transaction = { id: "t1", category_id: "c1" };

describe("updateTransaction undo shapes", () => {
  const values = (current: ChangeRecord | null, set: Record<string, unknown>) => {
    const parsed = updateTransaction.parse({ id: "t1", set });
    if (!parsed.ok) return parsed;
    const planned = updateTransaction.plan([transaction, current], parsed.value, NOW);
    const op = planned.ok ? planned.plan.ops[0] : undefined;
    return op && "values" in op ? op.values : planned;
  };

  it("restores a rule-set category by clearing the user flag", () => {
    expect(
      values(
        { category_id: "c2", category_override: 1 },
        { categoryId: "c1", categoryFromUser: false },
      ),
    ).toMatchObject({ category_id: "c1", category_override: 0 });
  });

  it("accepts the undo-only body shapes and still refuses other fields", () => {
    expect(updateTransaction.parse({ id: "t1", set: { countAsSpending: null } }).ok).toBe(true);
    expect(
      updateTransaction.parse({ id: "t1", set: { categoryId: "c1", categoryFromUser: false } }).ok,
    ).toBe(true);
    expect(
      updateTransaction.parse({ id: "t1", set: { categoryId: "c1", categoryFromUser: "no" } }).ok,
    ).toBe(false);
    expect(updateTransaction.parse({ id: "t1", set: { notes: null } }).ok).toBe(false);
    expect(
      updateTransaction.parse({ id: "t1", set: { amountCents: 1, countAsSpending: null } }).ok,
    ).toBe(false);
  });

  it("refuses categoryFromUser without categoryId, single and bulk", () => {
    for (const set of [
      { categoryFromUser: true },
      { categoryFromUser: false },
      { categoryFromUser: true, notes: "x" },
    ]) {
      expect(updateTransaction.parse({ id: "t1", set }).ok).toBe(false);
      expect(updateTransactions.parse({ ids: ["t1"], set }).ok).toBe(false);
    }
    expect(
      updateTransactions.parse({ ids: ["t1"], set: { categoryId: "c1", categoryFromUser: false } })
        .ok,
    ).toBe(true);
  });

  it("lets null reset only countAsSpending", () => {
    expect(
      values(
        { category_id: "c2", category_override: 1, count_as_spending: 1 },
        { countAsSpending: null },
      ),
    ).toMatchObject({ category_id: "c2", category_override: 1, count_as_spending: null });
    expect(updateTransaction.parse({ id: "t1", set: { reviewed: null } }).ok).toBe(false);
    expect(
      updateTransaction.parse({ id: "t1", set: { categoryId: null, countAsSpending: null } }).ok,
    ).toBe(true);
  });

  it("keeps the user flag when a patch only recategorizes", () => {
    expect(values(null, { categoryId: "c2" })).toMatchObject({ category_override: 1 });
  });

  it("resets countAsSpending to unset with null", () => {
    expect(
      values({ count_as_spending: 1, reviewed: 1 }, { countAsSpending: null, reviewed: false }),
    ).toMatchObject({ count_as_spending: null, reviewed: 0 });
  });
});

describe("updateTransaction", () => {
  it("parses through the transaction definition", () => {
    expect(updateTransaction.parse({ id: "t1", set: { categoryId: "c2" } })).toEqual({
      ok: true,
      value: { id: "t1", set: { categoryId: "c2" } },
    });
    expect(updateTransaction.parse({ id: "t1", set: { amountCents: 1 } }).ok).toBe(false);
    expect(updateTransaction.parse({ set: { categoryId: "c2" } }).ok).toBe(false);
  });

  it("reads only the rows it touches", () => {
    expect(updateTransaction.reads({ id: "t1", set: { categoryId: "c2" } })).toEqual([
      { table: "transactions", key: { id: "t1" } },
      { table: "transaction_overrides", key: { transaction_id: "t1" } },
    ]);
  });

  it("recategorizes with a before and after preview", () => {
    const planned = updateTransaction.plan(
      [transaction, null],
      { id: "t1", set: { categoryId: "c2" } },
      NOW,
    );
    expect(planned).toEqual({
      ok: true,
      plan: {
        ops: [
          {
            kind: "upsert",
            table: "transaction_overrides",
            key: { transaction_id: "t1" },
            values: {
              category_id: "c2",
              category_override: 1,
              notes: null,
              reviewed: null,
              count_as_spending: null,
              merchant: null,
              date: null,
              updated_at: NOW,
            },
          },
        ],
        preview: [
          {
            entity: "transaction",
            entityId: "t1",
            field: "transaction_id",
            before: null,
            after: "t1",
          },
          {
            entity: "transaction",
            entityId: "t1",
            field: "category_id",
            before: null,
            after: "c2",
          },
          {
            entity: "transaction",
            entityId: "t1",
            field: "category_override",
            before: null,
            after: 1,
          },
        ],
      },
    });
  });

  it("keeps fields the edit leaves out", () => {
    const current = {
      transaction_id: "t1",
      category_id: "c3",
      category_override: 1,
      notes: "mine",
      reviewed: 1,
      count_as_spending: 0,
    };
    const planned = updateTransaction.plan(
      [transaction, current],
      { id: "t1", set: { reviewed: false } },
      NOW,
    );
    expect(planned.ok && planned.plan.ops[0]).toMatchObject({
      values: {
        category_id: "c3",
        category_override: 1,
        notes: "mine",
        reviewed: 0,
        count_as_spending: 0,
      },
    });
    expect(planned.ok && planned.plan.preview).toEqual([
      { entity: "transaction", entityId: "t1", field: "reviewed", before: 1, after: 0 },
    ]);
  });

  it("trims a merchant name and refuses an empty one", () => {
    expect(updateTransaction.parse({ id: "t1", set: { merchant: " Corner Cafe " } })).toEqual({
      ok: true,
      value: { id: "t1", set: { merchant: "Corner Cafe" } },
    });
    expect(updateTransaction.parse({ id: "t1", set: { merchant: "  " } }).ok).toBe(false);
    expect(updateTransaction.parse({ id: "t1", set: { merchant: "x".repeat(101) } }).ok).toBe(
      false,
    );
  });

  it("refuses a date after today", () => {
    const later = updateTransaction.plan(
      [transaction, null],
      { id: "t1", set: { date: "2030-01-02" } },
      NOW,
    );
    expect(later).toMatchObject({
      ok: false,
      code: "invalid_input",
      message: "date cannot be after today",
    });
    expect(
      updateTransaction.plan([transaction, null], { id: "t1", set: { date: "2030-01-01" } }, NOW)
        .ok,
    ).toBe(true);
    expect(
      updateTransactions.plan(
        [transaction, null],
        { ids: ["t1"], set: { date: "2099-01-01" } },
        NOW,
      ),
    ).toMatchObject({ ok: false, code: "invalid_input" });
  });

  it("uses the caller's day, so the boundary hour follows the owner's time zone", () => {
    const lateEvening = "2030-01-02T03:00:00Z";
    const plan = (date: string) =>
      updateTransaction.plan(
        [transaction, null],
        { id: "t1", set: { date }, today: "2030-01-01" },
        lateEvening,
      );
    expect(plan("2030-01-02")).toMatchObject({ ok: false, code: "invalid_input" });
    expect(plan("2030-01-01").ok).toBe(true);
    expect(
      updateTransactions.plan(
        [transaction, null],
        { ids: ["t1"], set: { date: "2030-01-02" }, today: "2030-01-01" },
        lateEvening,
      ),
    ).toMatchObject({ ok: false, code: "invalid_input" });
    expect(updateTransactions.parse({ ids: ["t1"], set: { notes: "x" }, today: "x" }).ok).toBe(
      false,
    );
  });

  it("refuses a missing transaction", () => {
    expect(updateTransaction.plan([null, null], { id: "t9", set: { notes: "x" } }, NOW)).toEqual({
      ok: false,
      code: "not_found",
      message: "transaction not found",
    });
  });
});
