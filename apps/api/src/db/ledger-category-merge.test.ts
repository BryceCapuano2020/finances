import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeRule, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(
    db,
    () => "2026-01-15T00:00:00Z",
    () => "fixed",
  );
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([
    makeCategory({ id: "from", name: "Supermarket" }),
    makeCategory({ id: "into", name: "Groceries" }),
  ]);
  return { db, ledger };
};

const snapshot = (ledger: Awaited<ReturnType<typeof setup>>["ledger"]) =>
  ledger.snapshot("2026-01-01", "2026-12-31");

describe("mergeCategory", () => {
  it("moves transactions, overrides, budget lines, rules and settings, then removes the source", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", categoryId: "from" }),
      makeTransaction({ id: "t2", categoryId: "into" }),
    ]);
    await ledger.setOverride("t2", { categoryId: "from" });
    await ledger.setBudgetLine("2026-01", "from", 10_000);
    await ledger.setBudgetLine("2026-01", "into", 25_000);
    await ledger.setBudgetLine("2026-02", "from", 5_000);
    await ledger.createRule(
      makeRule({ actions: { setCategoryId: "from", paybackCategoryId: "from" } }),
    );
    await ledger.saveBudgetSettings({
      savingsTargetCents: 0,
      offCategoryIds: ["from", "into"],
      sinkingFunds: [{ categoryId: "from", targetCents: 100, dueDate: "2026-06-01" }],
    });

    expect(await ledger.mergeCategory("from", "into")).toBe("merged");

    const s = await snapshot(ledger);
    expect(s.categories.map((c) => c.id)).not.toContain("from");
    expect(s.transactions.map((t) => t.categoryId)).toEqual(["into", "into"]);
    expect(s.budget.map((b) => [b.month, b.categoryId, b.plannedCents])).toEqual([
      ["2026-01", "into", 35_000],
      ["2026-02", "into", 30_000],
    ]);
    expect(s.rules[0]?.actions).toEqual({ setCategoryId: "into", paybackCategoryId: "into" });
    expect(s.budgetSettings?.offCategoryIds).toEqual(["into"]);
    expect(s.budgetSettings?.sinkingFunds[0]?.categoryId).toBe("into");
  });

  it("moves the category a saved filter leaves out", async () => {
    const { ledger } = await setup();
    await ledger.createSavedFilter({
      name: "Rest",
      query: { exceptCategoryIds: ["from", "into"] },
    });
    await ledger.mergeCategory("from", "into");
    expect((await ledger.savedFilters())[0]?.query).toEqual({ exceptCategoryIds: ["into"] });
  });

  it("reports unknown and identical categories", async () => {
    const { ledger } = await setup();
    expect(await ledger.mergeCategory("nope", "into")).toBe("missing");
    expect(await ledger.mergeCategory("from", "nope")).toBe("missing");
    expect(await ledger.mergeCategory("from", "from")).toBe("same");
  });

  it("refuses to merge across types", async () => {
    const { ledger } = await setup();
    await ledger.upsertCategories([makeCategory({ id: "pay", name: "Paychecks", kind: "income" })]);
    expect(await ledger.mergeCategory("from", "pay")).toBe("kind");
    expect(await ledger.mergeCategory("pay", "into")).toBe("kind");
  });

  it("keeps a merged category from coming back through sync", async () => {
    const { ledger } = await setup();
    await ledger.mergeCategory("from", "into");
    await ledger.upsertCategories([makeCategory({ id: "from", name: "Supermarket" })]);
    await ledger.upsertTransactions([makeTransaction({ id: "t9", categoryId: "from" })]);
    const s = await snapshot(ledger);
    expect(s.categories.map((c) => c.id)).not.toContain("from");
    expect(s.transactions.map((t) => t.categoryId)).toEqual(["into"]);
  });

  it("follows a chain of merges", async () => {
    const { ledger } = await setup();
    await ledger.upsertCategories([makeCategory({ id: "last", name: "Food" })]);
    await ledger.mergeCategory("from", "into");
    await ledger.mergeCategory("into", "last");
    await ledger.upsertTransactions([makeTransaction({ id: "t9", categoryId: "from" })]);
    expect((await snapshot(ledger)).transactions[0]?.categoryId).toBe("last");
  });
});
