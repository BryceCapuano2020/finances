import { describe, expect, it } from "vitest";
import { changeFixture } from "../../../test/changes/fixture.ts";

describe("change log for daily edits", () => {
  it("undoes tags, including a deleted tag on transactions", async () => {
    const { ledger, latest, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(() => ledger.createTag("Trip"));
    const tag = await ledger.createTag("Trip");
    await expectUndoRestores(async () => {
      await ledger.setTransactionTags("t1", [tag.id]);
      expect((await latest())?.rows).toEqual([
        expect.objectContaining({
          entity: "transaction",
          entityId: "t1",
          field: "tag_ids",
          before: [],
          after: [tag.id],
        }),
      ]);
    });
    await ledger.setTransactionTags("t1", [tag.id]);
    await expectUndoRestores(() => ledger.updateTag(tag.id, "Travel"));
    await expectUndoRestores(() => ledger.deleteTag(tag.id));
  });

  it("undoes saved filters and settings", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    const filter = await ledger.createSavedFilter({ name: "Food", query: { categoryIds: ["c1"] } });
    await expectUndoRestores(() => ledger.updateSavedFilter(filter.id, { name: "Meals" }));
    await expectUndoRestores(() => ledger.deleteSavedFilter(filter.id));
    await expectUndoRestores(() =>
      ledger.saveBudgetSettings({
        savingsTargetCents: 50_000,
        offCategoryIds: ["c2"],
        sinkingFunds: [],
      }),
    );
    await expectUndoRestores(() =>
      ledger.savePreferences({ spendingChart: "difference", compareTo: "lastYear" }),
    );
    await expectUndoRestores(() => ledger.setRecurringDecision("gym", "confirmed"));
  });

  it("undoes transfer pairs, payback links and a budget copy", async () => {
    const { ledger, expectUndoRestores } = await changeFixture();
    await expectUndoRestores(() => ledger.confirmTransferPair("t1", "t2"));
    const pair = await ledger.confirmTransferPair("t1", "t2");
    await expectUndoRestores(() => ledger.deleteTransferPair(pair?.id ?? ""));
    await expectUndoRestores(() => ledger.createPaybackLink("t1", "t2"));
    const link = await ledger.createPaybackLink("t1", "t2");
    await expectUndoRestores(() => ledger.createPaybackLink("t3", "t2"));
    await expectUndoRestores(() => ledger.deletePaybackLink(link.id));
    await ledger.setBudgetLine("2030-01", "c1", 40_000);
    await expectUndoRestores(() => ledger.copyPreviousBudget("2030-02"));
  });

  it("labels link rows with their merchants, accounts and amounts", async () => {
    const { ledger, latest } = await changeFixture();
    await ledger.createPaybackLink("t1", "t3");
    const payback = (await latest())?.rows[0];
    expect(payback).toMatchObject({
      entity: "payback_link",
      label: "Corner Market ← Bus Line",
      date: "2026-01-12",
    });
    expect(payback?.amountCents).toBeTypeOf("number");
    await ledger.confirmTransferPair("t1", "t2");
    const transfer = (await latest())?.rows[0];
    expect(transfer).toMatchObject({ entity: "transfer_link", date: "2026-01-10" });
    expect(transfer?.label).toMatch(/ → /);
    expect(transfer?.amountCents).toBeTypeOf("number");
  });
});
