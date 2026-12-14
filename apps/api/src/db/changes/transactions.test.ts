import { describe, expect, it } from "vitest";
import { makeInsight, makeTransaction } from "../../../test/builders.ts";
import { changeFixture } from "../../../test/changes/fixture.ts";

describe("change log for transactions", () => {
  it("logs a category override and undoes it back to no override", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(async () => {
      await ledger.setOverride("t1", { categoryId: "c2" });
      const rows = (await latest())?.rows ?? [];
      expect(rows).toContainEqual({
        entity: "transaction",
        entityId: "t1",
        field: "category_id",
        before: null,
        after: "c2",
        label: "Corner Market",
        date: "2026-01-10",
        amountCents: -5_000,
      });
    });
    await ledger.setOverride("t1", { categoryId: "c2" });
    await expectUndoRestores(() => ledger.setOverride("t1", { notes: "split", reviewed: true }));
  });

  it("records the transaction amount on each of its rows", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.setOverride("t1", { categoryId: "c2", notes: "split" });
    const rows = (await latest())?.rows ?? [];
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.every((r) => r.amountCents === -5_000)).toBe(true);
  });

  it("logs a rule apply over several rows as one rule batch and undoes it", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    const rule = await ledger.createRule({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "c2" },
    });
    const actor = { kind: "rule" as const, ruleId: rule.id, name: "Corner Market" };
    await expectUndoRestores(async () => {
      await ledger.applyRuleToExisting(rule.id, "2026-12-31");
      const batch = await latest();
      expect(batch?.actor).toEqual(actor);
      const rows = batch?.rows.filter((r) => r.field === "category_id") ?? [];
      expect(rows.sort((a, b) => a.entityId.localeCompare(b.entityId))).toEqual([
        expect.objectContaining({ entityId: "t1", before: "c1", after: "c2" }),
        expect.objectContaining({ entityId: "t2", before: null, after: "c2" }),
      ]);
    });
  });

  it("logs a rule restore", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(async () => {
      await ledger.restoreStates([{ id: "t1", categoryId: "c2", merchant: "Corner Mkt" }]);
      expect((await latest())?.rows).toEqual([
        expect.objectContaining({
          field: "merchant",
          before: "Corner Market",
          after: "Corner Mkt",
        }),
        expect.objectContaining({ field: "category_id", before: "c1", after: "c2" }),
      ]);
    });
  });

  it("previews a rule apply without writing and refuses an unknown rule", async () => {
    const { ledger, latest } = await changeFixture();
    const rule = await ledger.createRule({
      criteria: { merchant: { op: "eq", value: "Corner Market" } },
      actions: { setCategoryId: "c2", addTags: [] },
    });
    const created = await latest();
    const outcome = await ledger.applyRuleToExisting(rule.id, "2026-12-31", { dryRun: true });
    expect(outcome.ok && outcome.preview.map((r) => [r.entityId, r.field, r.after]).sort()).toEqual(
      [
        ["t1", "category_id", "c2"],
        ["t2", "category_id", "c2"],
      ],
    );
    expect((await latest())?.id).toBe(created?.id);
    expect(await ledger.applyRuleToExisting("nope", "2026-12-31")).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("sets many overrides in one log write", async () => {
    const { db, ledger, latest, expectUndoRestores } = await changeFixture();
    const ids = Array.from({ length: 500 }, (_, i) => `bulk${i}`);
    await ledger.upsertTransactions(ids.map((id) => makeTransaction({ id })));
    let batches = 0;
    const batch = db.batch.bind(db);
    db.batch = ((statements: D1PreparedStatement[]) => {
      batches += 1;
      return batch(statements);
    }) as typeof db.batch;
    await expectUndoRestores(async () => {
      const outcome = await ledger.setOverrides(ids, { categoryId: "c2", reviewed: true });
      expect(outcome.ok).toBe(true);
      expect(batches).toBe(1);
      expect(new Set((await latest())?.rows.map((r) => r.entityId)).size).toBe(500);
    });
    expect(await ledger.setOverrides(["t1", "nope"], { notes: "x" })).toMatchObject({
      ok: false,
      code: "not_found",
    });
  });

  it("undoes a category merge", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    await ledger.setOverride("t3", { categoryId: "c2" });
    await ledger.setBudgetLine("2030-01", "c2", 10_000);
    await ledger.setBudgetLine("2030-02", "c2", 20_000);
    await ledger.setBudgetLine("2030-01", "c1", 5_000);
    await ledger.createRule({
      criteria: { statementContains: "BUS" },
      actions: { setCategoryId: "c2" },
    });
    await ledger.createSavedFilter({ name: "Home", query: { categoryIds: ["c2"] } });
    await ledger.saveBudgetSettings({
      savingsTargetCents: 0,
      offCategoryIds: ["c2"],
      sinkingFunds: [],
    });
    await expectUndoRestores(() => ledger.mergeCategory("c2", "c1"));
  });

  it("undoes an insight dismissal", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    await ledger.saveInsights([makeInsight()]);
    await expectUndoRestores(() => ledger.dismissInsight("k1"));
  });
});
