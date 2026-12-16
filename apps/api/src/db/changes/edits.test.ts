import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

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
});
