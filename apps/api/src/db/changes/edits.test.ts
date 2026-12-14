import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

const newGoal = {
  name: "Trip fund",
  targetCents: 240_000,
  currentCents: 0,
  monthlyPlannedCents: 20_000,
};

describe("change log for edits", () => {
  it("logs a budget line change with before and after and undoes it", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    await ledger.setBudgetLine("2030-01", "c1", 40_000);
    await expectUndoRestores(async () => {
      await ledger.setBudgetLine("2030-01", "c1", 45_000);
      expect((await latest())?.rows).toEqual([
        {
          entity: "budget_line",
          entityId: "2030-01|c1",
          field: "planned_cents",
          before: 40_000,
          after: 45_000,
          label: "Groceries",
          date: "2030-01",
        },
      ]);
    });
    await expectUndoRestores(() => ledger.deleteBudgetLine("2030-01", "c1"));
  });

  it("logs the user as actor and nothing for a no-op", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.updateAccount("a1", { userName: "Main" });
    expect((await latest())?.actor).toEqual({ kind: "user" });
    const count = (await ledger.changes(null, 50)).batches.length;
    await ledger.updateAccount("a1", { userName: "Main" });
    expect((await ledger.changes(null, 50)).batches).toHaveLength(count);
  });

  it("undoes account, category and rule edits", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(() => ledger.updateAccount("a1", { hidden: true }));
    await expectUndoRestores(() => ledger.updateCategory("c1", { name: "Food", kind: "income" }));
    await expectUndoRestores(() =>
      ledger.createCategory({
        name: "Pets",
        group: "Home",
        kind: "expense",
        variability: null,
        rollover: false,
        emoji: "p",
        disabled: false,
      }),
    );
    const rule = await ledger.createRule({
      criteria: { merchant: { op: "eq", value: "Bus Line" } },
      actions: { setCategoryId: "c2" },
    });
    await ledger.createRule({
      criteria: { statementContains: "CORNER" },
      actions: { setCategoryId: "c2" },
    });
    await expectUndoRestores(() =>
      ledger.updateRule(rule.id, { actions: { setCategoryId: "c1" } }),
    );
    const ids = (await ledger.rules()).map((r) => r.id);
    await expectUndoRestores(() => ledger.reorderRules([...ids].reverse()));
    await expectUndoRestores(() => ledger.deleteRule(rule.id));
  });

  it("undoes a deleted goal by recreating it with its id", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    const goal = await ledger.createGoal({
      ...newGoal,
      accountIds: ["a1"],
      targetMonth: "2030-08",
    });
    expect((await latest())?.rows[0]).toMatchObject({ entity: "goal", field: "*", before: null });
    await expectUndoRestores(async () => {
      await ledger.deleteGoal(goal.id);
      expect((await latest())?.rows[0]).toMatchObject({
        entity: "goal",
        entityId: goal.id,
        field: "*",
        after: null,
        label: "Trip fund",
        before: { name: "Trip fund", target_cents: 240_000, account_ids_json: '["a1"]' },
      });
    });
    expect((await ledger.snapshot("2030-01-01", "2030-01-31")).goals).toContainEqual(goal);
    await expectUndoRestores(() => ledger.updateGoal(goal.id, { currentCents: 5_000 }));
  });
});
