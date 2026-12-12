import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  let n = 0;
  const ledger = d1Ledger(testD1(), undefined, () => `id${++n}`);
  await ledger.upsertAccounts([makeAccount(), makeAccount({ id: "a2", externalId: "e2" })]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Rent" })]);
  await ledger.upsertTransactions(
    ["t1", "t2", "t3"].map((id, i) => makeTransaction({ id, date: `2026-01-0${i + 1}` })),
  );
  return ledger;
};

const wide = { limit: 100 };
const snapshot = (ledger: Awaited<ReturnType<typeof setup>>) =>
  ledger.snapshot("2026-01-01", "2026-12-31");
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("transaction details", () => {
  it("round trips logo, counterparty and category confidence", async () => {
    const ledger = await setup();
    const detail = {
      logoUrl: "https://logo.example/x.png",
      counterparty: "Corner Market Inc",
      categoryConfidence: "high" as const,
    };
    await ledger.upsertTransactions([makeTransaction({ id: "t1", ...detail })]);
    expect(await ledger.transactionById("t1")).toMatchObject(detail);
    expect(await ledger.transactionById("t2")).not.toHaveProperty("logoUrl");
  });
});

describe("tags", () => {
  it("creates, renames and lists tags", async () => {
    const ledger = await setup();
    const tag = await ledger.createTag("Trip");
    expect(tag).toEqual({ id: "manual:id1", name: "Trip" });
    expect(await ledger.updateTag(tag.id, "Holiday")).toEqual({ id: tag.id, name: "Holiday" });
    expect(await ledger.updateTag("nope", "x")).toBeNull();
    expect((await snapshot(ledger)).tags).toEqual([{ id: tag.id, name: "Holiday" }]);
  });

  it("sets tags on a transaction and keeps them across sync upserts", async () => {
    const ledger = await setup();
    const a = await ledger.createTag("A");
    const b = await ledger.createTag("B");
    expect(await ledger.setTransactionTags("t1", [b.id, a.id])).toBe(true);
    expect(await ledger.setTransactionTags("nope", [a.id])).toBe(false);
    await ledger.upsertTransactions([makeTransaction({ id: "t1", merchant: "Renamed" })]);
    expect(await ledger.transactionById("t1")).toMatchObject({
      merchant: "Renamed",
      tagIds: [a.id, b.id],
    });
    await ledger.setTransactionTags("t1", []);
    expect(await ledger.transactionById("t1")).not.toHaveProperty("tagIds");
  });

  it("adds tags carried by an upserted transaction and ignores unknown tags", async () => {
    const ledger = await setup();
    const a = await ledger.createTag("A");
    await ledger.upsertTransactions([makeTransaction({ id: "t1", tagIds: [a.id, "ghost"] })]);
    expect((await ledger.transactionById("t1"))?.tagIds).toEqual([a.id]);
  });

  it("deleting a tag removes it from transactions", async () => {
    const ledger = await setup();
    const a = await ledger.createTag("A");
    await ledger.setTransactionTags("t1", [a.id]);
    expect(await ledger.deleteTag(a.id)).toBe(true);
    expect(await ledger.deleteTag(a.id)).toBe(false);
    expect(await ledger.transactionById("t1")).not.toHaveProperty("tagIds");
  });

  it("rejects a duplicate tag name", async () => {
    const ledger = await setup();
    await ledger.createTag("A");
    await expect(ledger.createTag("A")).rejects.toThrow();
  });
});

describe("transfer pairs", () => {
  it("replaces only unconfirmed pairs and skips unknown transactions", async () => {
    const ledger = await setup();
    await ledger.replaceAutoTransferPairs([
      { id: "p1", outId: "t1", inId: "t2", confirmed: false },
      { id: "p2", outId: "t1", inId: "ghost", confirmed: false },
    ]);
    expect((await snapshot(ledger)).transferPairs).toEqual([
      { id: "p1", outId: "t1", inId: "t2", confirmed: false },
    ]);
    const manual = await ledger.confirmTransferPair("t2", "t3");
    expect(manual).toEqual({ id: "manual:id1", outId: "t2", inId: "t3", confirmed: true });
    await ledger.replaceAutoTransferPairs([]);
    expect((await snapshot(ledger)).transferPairs).toEqual([manual]);
  });

  it("confirming an existing suggestion keeps its id", async () => {
    const ledger = await setup();
    await ledger.replaceAutoTransferPairs([
      { id: "p1", outId: "t1", inId: "t2", confirmed: false },
    ]);
    expect(await ledger.confirmTransferPair("t1", "t2")).toEqual({
      id: "p1",
      outId: "t1",
      inId: "t2",
      confirmed: true,
    });
    expect(await ledger.confirmTransferPair("t1", "ghost")).toBeNull();
  });

  it("deletes a pair and drops it when a transaction is removed", async () => {
    const ledger = await setup();
    const pair = await ledger.confirmTransferPair("t1", "t2");
    await ledger.removeTransactions(["t2"]);
    expect((await snapshot(ledger)).transferPairs).toEqual([]);
    expect(await ledger.deleteTransferPair(pair?.id ?? "")).toBe(false);
    const again = await ledger.confirmTransferPair("t1", "t3");
    expect(await ledger.deleteTransferPair(again?.id ?? "")).toBe(true);
  });
});

describe("dismissed suggestions", () => {
  it("keeps a deleted transfer pair gone when the same suggestion comes back", async () => {
    const ledger = await setup();
    const pair = { id: "p1", outId: "t1", inId: "t2", confirmed: false };
    await ledger.replaceAutoTransferPairs([pair]);
    expect(await ledger.deleteTransferPair("p1")).toBe(true);
    expect(await ledger.deleteTransferPair("p1")).toBe(false);
    await ledger.replaceAutoTransferPairs([pair, { ...pair, id: "p2", outId: "t1", inId: "t3" }]);
    expect(ids((await snapshot(ledger)).transferPairs ?? [])).toEqual(["p2"]);
  });

  it("lets a manual confirmation bring a dismissed pair back", async () => {
    const ledger = await setup();
    await ledger.replaceAutoTransferPairs([
      { id: "p1", outId: "t1", inId: "t2", confirmed: false },
    ]);
    await ledger.deleteTransferPair("p1");
    expect(await ledger.confirmTransferPair("t1", "t2")).toMatchObject({ confirmed: true });
    expect(ids((await snapshot(ledger)).transferPairs ?? [])).toHaveLength(1);
  });

  it("keeps a deleted payback link gone when the same suggestion comes back", async () => {
    const ledger = await setup();
    const link = { id: "k1", chargeId: "t1", paybackId: "t2", confirmed: false };
    await ledger.replacePaybackSuggestions([link]);
    expect(await ledger.deletePaybackLink("k1")).toBe(true);
    await ledger.replacePaybackSuggestions([link]);
    expect((await snapshot(ledger)).paybackLinks).toEqual([]);
    expect(await ledger.confirmPaybackLink("k1")).toBeNull();
  });
});

describe("manual payback links", () => {
  it("creates a confirmed link and replaces any link for that payback", async () => {
    const ledger = await setup();
    await ledger.replacePaybackSuggestions([
      { id: "k1", chargeId: "t1", paybackId: "t3", confirmed: false },
    ]);
    const link = await ledger.createPaybackLink("t2", "t3");
    expect(link).toEqual({ id: "manual:id1", chargeId: "t2", paybackId: "t3", confirmed: true });
    expect((await snapshot(ledger)).paybackLinks).toEqual([link]);
    expect(await ledger.createPaybackLink("t1", "t3")).toMatchObject({ chargeId: "t1" });
    expect((await snapshot(ledger)).paybackLinks).toHaveLength(1);
  });

  it("brings a dismissed payback back when the user links it", async () => {
    const ledger = await setup();
    await ledger.replacePaybackSuggestions([
      { id: "k1", chargeId: "t1", paybackId: "t3", confirmed: false },
    ]);
    await ledger.deletePaybackLink("k1");
    await ledger.createPaybackLink("t2", "t3");
    expect(ids((await snapshot(ledger)).paybackLinks ?? [])).toHaveLength(1);
  });

  it("looks up a category kind", async () => {
    const ledger = await setup();
    expect(await ledger.categoryKind("c1")).toBe("expense");
    expect(await ledger.categoryKind("nope")).toBeNull();
  });
});

describe("dismissed paybacks", () => {
  it("does not suggest a dismissed payback again, even against another charge", async () => {
    const ledger = await setup();
    await ledger.replacePaybackSuggestions([
      { id: "k1", chargeId: "t1", paybackId: "t3", confirmed: false },
    ]);
    await ledger.deletePaybackLink("k1");
    await ledger.replacePaybackSuggestions([
      { id: "k2", chargeId: "t2", paybackId: "t3", confirmed: false },
      { id: "k3", chargeId: "t2", paybackId: "t1", confirmed: false },
    ]);
    expect(ids((await snapshot(ledger)).paybackLinks ?? [])).toEqual(["k3"]);
  });
});

describe("payback links", () => {
  it("replaces only unconfirmed suggestions and confirms one", async () => {
    const ledger = await setup();
    await ledger.replacePaybackSuggestions([
      { id: "k1", chargeId: "t1", paybackId: "t2", confirmed: false },
      { id: "k2", chargeId: "t1", paybackId: "t3", confirmed: false },
    ]);
    expect(await ledger.confirmPaybackLink("k1")).toEqual({
      id: "k1",
      chargeId: "t1",
      paybackId: "t2",
      confirmed: true,
    });
    expect(await ledger.confirmPaybackLink("nope")).toBeNull();
    await ledger.replacePaybackSuggestions([]);
    expect(ids((await snapshot(ledger)).paybackLinks ?? [])).toEqual(["k1"]);
    expect(await ledger.deletePaybackLink("k1")).toBe(true);
    expect(await ledger.deletePaybackLink("k1")).toBe(false);
  });
});

describe("search", () => {
  it("matches text in merchant, notes and counterparty", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", merchant: "Blue Bottle" }),
      makeTransaction({ id: "t2", merchant: "Other", counterparty: "Bottle Shop" }),
      makeTransaction({ id: "t3", merchant: "Other" }),
    ]);
    await ledger.setOverride("t3", { notes: "bottle refund" });
    const found = await ledger.transactions({ ...wide, text: "BOTTLE" });
    expect(ids(found).sort()).toEqual(["t1", "t2", "t3"]);
    expect(await ledger.transactions({ ...wide, text: "50%" })).toEqual([]);
  });

  it("matches a category name and an amount of either sign", async () => {
    const ledger = await setup();
    await ledger.upsertCategories([makeCategory({ id: "cafes", name: "Coffee Shops" })]);
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", merchant: "A", amountCents: -1250, categoryId: "cafes" }),
      makeTransaction({ id: "t2", merchant: "B", amountCents: 1250 }),
      makeTransaction({ id: "t3", merchant: "C", amountCents: -1251 }),
    ]);
    const found = async (text: string) => ids(await ledger.transactions({ ...wide, text })).sort();
    expect(await found("12.50")).toEqual(["t1", "t2"]);
    expect(await found("$12.50")).toEqual(["t1", "t2"]);
    expect(await found("-12.50")).toEqual(["t1", "t2"]);
    expect(await found("coffee shops")).toEqual(["t1"]);
  });

  it("filters by accounts, categories, tags, amounts, review state and dates", async () => {
    const ledger = await setup();
    const tag = await ledger.createTag("A");
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", accountId: "a2", amountCents: -100, categoryId: "c2" }),
      makeTransaction({ id: "t2", amountCents: -900, reviewed: true }),
    ]);
    await ledger.setTransactionTags("t3", [tag.id]);
    const search = async (query: object) => ids(await ledger.transactions({ ...wide, ...query }));
    expect(await search({ accountIds: ["a2"] })).toEqual(["t1"]);
    expect(await search({ accountId: "a2" })).toEqual(["t1"]);
    expect(await search({ categoryIds: ["c2"] })).toEqual(["t1"]);
    expect(await search({ tagIds: [tag.id] })).toEqual(["t3"]);
    expect(await search({ minCents: 50, maxCents: 500 })).toEqual(["t1"]);
    expect(await search({ minCents: 50, maxCents: 500, direction: "out" })).toEqual(["t1"]);
    expect(await search({ minCents: 50, maxCents: 500, direction: "in" })).toEqual([]);
    expect(await search({ reviewed: true })).toEqual(["t2"]);
    expect(await search({ reviewed: false })).toEqual(["t1", "t3"]);
    expect(await search({ from: "2026-01-03", to: "2026-01-03" })).toEqual(["t3"]);
  });
});

describe("saved filters", () => {
  it("creates, updates, lists and deletes", async () => {
    const ledger = await setup();
    const filter = await ledger.createSavedFilter({ name: "Big", query: { minCents: 1_000 } });
    expect(filter).toEqual({ id: "manual:id1", name: "Big", query: { minCents: 1_000 } });
    expect(await ledger.updateSavedFilter(filter.id, { query: { text: "x" } })).toEqual({
      ...filter,
      query: { text: "x" },
    });
    expect(await ledger.savedFilters()).toEqual([{ ...filter, query: { text: "x" } }]);
    expect(await ledger.updateSavedFilter("nope", { name: "x" })).toBeNull();
    expect(await ledger.deleteSavedFilter(filter.id)).toBe(true);
    expect(await ledger.deleteSavedFilter(filter.id)).toBe(false);
  });
});

describe("budget settings", () => {
  it("defaults to empty and saves the whole object", async () => {
    const ledger = await setup();
    const empty = {
      savingsTargetCents: 0,
      cappedCategoryIds: [],
      offCategoryIds: [],
      sinkingFunds: [],
    };
    expect((await snapshot(ledger)).budgetSettings).toEqual(empty);
    const saved = {
      savingsTargetCents: 50_000,
      cappedCategoryIds: ["c1"],
      offCategoryIds: ["c2"],
      sinkingFunds: [{ categoryId: "c2", targetCents: 120_000, dueDate: "2026-12-01" }],
    };
    expect(await ledger.saveBudgetSettings(saved)).toEqual(saved);
    expect((await snapshot(ledger)).budgetSettings).toEqual(saved);
    expect(await ledger.budgetSettings()).toEqual(saved);
  });
});

describe("buffer target", () => {
  const base = {
    savingsTargetCents: 0,
    cappedCategoryIds: [],
    offCategoryIds: [],
    sinkingFunds: [],
  };

  it("is absent until set and loads into the snapshot", async () => {
    const ledger = await setup();
    expect(await snapshot(ledger)).not.toHaveProperty("bufferTargetCents");
    const saved = await ledger.saveBudgetSettings({ ...base, bufferTargetCents: 500_000 });
    expect(saved).toEqual({ ...base, bufferTargetCents: 500_000 });
    const loaded = await snapshot(ledger);
    expect(loaded.bufferTargetCents).toBe(500_000);
    expect(loaded.budgetSettings).toEqual(base);
    expect(await ledger.budgetSettings()).toEqual({ ...base, bufferTargetCents: 500_000 });
  });

  it("keeps the buffer when a save omits it", async () => {
    const ledger = await setup();
    await ledger.saveBudgetSettings({ ...base, bufferTargetCents: 500_000 });
    const saved = await ledger.saveBudgetSettings({ ...base, savingsTargetCents: 1_000 });
    expect(saved).toEqual({ ...base, savingsTargetCents: 1_000, bufferTargetCents: 500_000 });
    expect((await snapshot(ledger)).bufferTargetCents).toBe(500_000);
  });

  it("clears the buffer on an explicit null", async () => {
    const ledger = await setup();
    await ledger.saveBudgetSettings({ ...base, bufferTargetCents: 500_000 });
    expect(await ledger.saveBudgetSettings({ ...base, bufferTargetCents: null })).toEqual(base);
    expect(await snapshot(ledger)).not.toHaveProperty("bufferTargetCents");
  });
});

describe("copy previous budget", () => {
  it("copies planned amounts with rollover 0 only when the month is empty", async () => {
    const ledger = await setup();
    await ledger.replaceBudget("2025-12", [
      { month: "2025-12", categoryId: "c1", plannedCents: 100, rolloverCents: 5 },
      { month: "2025-12", categoryId: "c2", plannedCents: 200, rolloverCents: 0 },
    ]);
    const copied = await ledger.copyPreviousBudget("2026-01");
    expect(copied).toEqual([
      { month: "2026-01", categoryId: "c1", plannedCents: 100, rolloverCents: 0 },
      { month: "2026-01", categoryId: "c2", plannedCents: 200, rolloverCents: 0 },
    ]);
    await ledger.setBudgetLine("2025-12", "c1", 999);
    expect(await ledger.copyPreviousBudget("2026-01")).toEqual(copied);
    expect(await ledger.copyPreviousBudget("2026-06")).toEqual([]);
  });
});
