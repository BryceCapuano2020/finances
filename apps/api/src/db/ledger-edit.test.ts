import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeGoal, makeRule } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const ledger = d1Ledger(testD1(), undefined, () => "fixed");
  await ledger.upsertCategories([makeCategory()]);
  return ledger;
};

const snapshot = (ledger: Awaited<ReturnType<typeof setup>>) =>
  ledger.snapshot("2026-01-01", "2026-12-31");

describe("budget lines", () => {
  it("upserts a line with rollover 0 and deletes it", async () => {
    const ledger = await setup();
    const line = { month: "2026-01", categoryId: "c1", plannedCents: 40_000, rolloverCents: 0 };
    expect(await ledger.setBudgetLine("2026-01", "c1", 40_000)).toEqual(line);
    expect(await ledger.setBudgetLine("2026-01", "c1", 50_000)).toEqual({
      ...line,
      plannedCents: 50_000,
    });
    expect((await snapshot(ledger)).budget).toHaveLength(1);
    expect(await ledger.deleteBudgetLine("2026-01", "c1")).toBe(true);
    expect(await ledger.deleteBudgetLine("2026-01", "c1")).toBe(false);
    expect((await snapshot(ledger)).budget).toEqual([]);
  });

  it("returns null for an unknown category", async () => {
    const ledger = await setup();
    expect(await ledger.setBudgetLine("2026-01", "nope", 1)).toBeNull();
  });
});

describe("categories", () => {
  const input = {
    name: "Pets",
    group: "Home",
    kind: "expense" as const,
    variability: null,
    rollover: false,
    emoji: "p",
    disabled: false,
  };

  it("creates with a manual id", async () => {
    const ledger = await setup();
    const created = await ledger.createCategory(input);
    expect(created).toEqual({ ...input, id: "manual:fixed" });
    expect((await snapshot(ledger)).categories).toContainEqual(created);
  });

  it("updates only the given fields and returns null for unknown ids", async () => {
    const ledger = await setup();
    const updated = await ledger.updateCategory("c1", { name: "Food", variability: null });
    expect(updated).toEqual(makeCategory({ name: "Food", variability: null }));
    expect(await ledger.updateCategory("nope", { name: "x" })).toBeNull();
  });

  it("changes the kind and reads it back", async () => {
    const ledger = await setup();
    await ledger.updateCategory("c1", { kind: "transfer" });
    expect((await snapshot(ledger)).categories.find((c) => c.id === "c1")?.kind).toBe("transfer");
  });

  it("keeps a user-changed kind when a sync upserts the category again", async () => {
    const ledger = await setup();
    await ledger.updateCategory("c1", { kind: "transfer" });
    await ledger.upsertCategories([makeCategory({ name: "Synced" })]);
    const found = (await snapshot(ledger)).categories.find((c) => c.id === "c1");
    expect(found).toMatchObject({ kind: "transfer", name: "Synced" });
  });

  it("still takes the synced kind when the user never changed it", async () => {
    const ledger = await setup();
    await ledger.upsertCategories([makeCategory({ kind: "income" })]);
    expect((await snapshot(ledger)).categories.find((c) => c.id === "c1")?.kind).toBe("income");
  });
});

describe("goals", () => {
  const input = { name: "Trip", targetCents: 100_000, currentCents: 0, monthlyPlannedCents: 5_000 };

  it("creates, updates and deletes", async () => {
    const ledger = await setup();
    const created = await ledger.createGoal(input);
    expect(created).toEqual({ ...input, id: "manual:fixed" });
    expect(await ledger.updateGoal(created.id, { currentCents: 7_000 })).toEqual({
      ...created,
      currentCents: 7_000,
    });
    expect((await snapshot(ledger)).goals).toEqual([{ ...created, currentCents: 7_000 }]);
    expect(await ledger.deleteGoal(created.id)).toBe(true);
    expect(await ledger.deleteGoal(created.id)).toBe(false);
    expect(await ledger.updateGoal("nope", { name: "x" })).toBeNull();
  });

  it("saves and reads linked accounts", async () => {
    const ledger = await setup();
    const created = await ledger.createGoal({ ...input, accountIds: ["a", "b"] });
    expect((await snapshot(ledger)).goals).toEqual([created]);
    expect(await ledger.updateGoal(created.id, { accountIds: ["b"] })).toMatchObject({
      accountIds: ["b"],
    });
    await ledger.updateGoal(created.id, { accountIds: [] });
    expect((await snapshot(ledger)).goals[0]?.accountIds).toBeUndefined();
  });

  it("saves, reads and clears a target month", async () => {
    const ledger = await setup();
    const created = await ledger.createGoal({ ...input, targetMonth: "2031-06" });
    expect((await snapshot(ledger)).goals).toEqual([created]);
    expect(await ledger.updateGoal(created.id, { targetMonth: "" })).not.toHaveProperty(
      "targetMonth",
    );
    expect((await snapshot(ledger)).goals[0]?.targetMonth).toBeUndefined();
  });

  it("keeps imported goals", async () => {
    const ledger = await setup();
    await ledger.replaceGoals("monarch", [makeGoal()]);
    expect(await ledger.updateGoal("g1", { name: "Renamed" })).toMatchObject({ name: "Renamed" });
  });
});

describe("rules", () => {
  const { id: _id, ...input } = makeRule();
  const ids = (ledger: Awaited<ReturnType<typeof setup>>) =>
    ledger.rules().then((rules) => rules.map((r) => r.id));

  it("creates in order, updates and deletes", async () => {
    let n = 0;
    const ledger = d1Ledger(testD1(), undefined, () => `r${++n}`);
    const first = await ledger.createRule(input);
    await ledger.createRule(input);
    expect(first).toEqual({ ...input, id: "manual:r1" });
    expect(await ids(ledger)).toEqual(["manual:r1", "manual:r2"]);
    expect(await ledger.updateRule("manual:r1", { actions: { setMerchant: "X" } })).toEqual({
      ...first,
      actions: { setMerchant: "X" },
    });
    expect(await ledger.deleteRule("manual:r1")).toBe(true);
    expect(await ledger.deleteRule("manual:r1")).toBe(false);
    expect(await ledger.updateRule("nope", { criteria: {} })).toBeNull();
    expect(await ids(ledger)).toEqual(["manual:r2"]);
  });

  it("reorders and serves rules in position order in snapshots", async () => {
    let n = 0;
    const ledger = d1Ledger(testD1(), undefined, () => `r${++n}`);
    for (let i = 0; i < 3; i++) await ledger.createRule(input);
    expect(await ledger.reorderRules(["manual:r3", "manual:r1", "manual:r2"])).toBe(true);
    const expected = ["manual:r3", "manual:r1", "manual:r2"];
    expect(await ids(ledger)).toEqual(expected);
    expect((await snapshot(ledger)).rules.map((r) => r.id)).toEqual(expected);
  });

  it("rejects an order that is not every rule once", async () => {
    let n = 0;
    const ledger = d1Ledger(testD1(), undefined, () => `r${++n}`);
    await ledger.createRule(input);
    await ledger.createRule(input);
    expect(await ledger.reorderRules(["manual:r1"])).toBe(false);
    expect(await ledger.reorderRules(["manual:r1", "manual:r1"])).toBe(false);
    expect(await ledger.reorderRules(["manual:r1", "nope"])).toBe(false);
    expect(await ids(ledger)).toEqual(["manual:r1", "manual:r2"]);
  });
});

describe("account display", () => {
  const seed = async () => {
    const ledger = await setup();
    await ledger.upsertAccounts([makeAccount({ mask: "0000", officialName: "Premier" })]);
    return ledger;
  };
  const account = async (ledger: Awaited<ReturnType<typeof setup>>) =>
    (await snapshot(ledger)).accounts[0];

  it("stores the owner's name and hidden flag", async () => {
    const ledger = await seed();
    expect(await ledger.updateAccount("a1", { userName: "Joint", hidden: true })).toMatchObject({
      userName: "Joint",
      hidden: true,
    });
    expect(await account(ledger)).toMatchObject({ userName: "Joint", hidden: true, mask: "0000" });
    await ledger.updateAccount("a1", { userName: null, hidden: false });
    const cleared = await account(ledger);
    expect(cleared?.userName).toBeUndefined();
    expect(cleared?.hidden).toBeUndefined();
  });

  it("keeps the owner's choices through a sync", async () => {
    const ledger = await seed();
    await ledger.updateAccount("a1", { userName: "Joint", hidden: true });
    await ledger.upsertAccounts([makeAccount({ name: "Synced name", mask: "1111" })]);
    expect(await account(ledger)).toMatchObject({
      name: "Synced name",
      mask: "1111",
      userName: "Joint",
      hidden: true,
    });
  });

  it("returns null for an unknown account", async () => {
    expect(await (await seed()).updateAccount("nope", { hidden: true })).toBeNull();
  });
});
