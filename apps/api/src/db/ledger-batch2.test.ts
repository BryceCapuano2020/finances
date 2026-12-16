import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const ledger = d1Ledger(testD1(), () => "2026-02-01T00:00:00Z");
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory()]);
  await ledger.upsertTransactions([makeTransaction({ id: "t1" }), makeTransaction({ id: "t2" })]);
  return ledger;
};

describe("countAsSpending", () => {
  it("is absent until the user sets it, then survives sync upserts", async () => {
    const ledger = await setup();
    expect(await ledger.transactionById("t1")).not.toHaveProperty("countAsSpending");
    await ledger.setOverride("t1", { countAsSpending: false });
    await ledger.upsertTransactions([makeTransaction({ id: "t1", merchant: "Renamed" })]);
    expect(await ledger.transactionById("t1")).toMatchObject({
      merchant: "Renamed",
      countAsSpending: false,
    });
    await ledger.setOverride("t1", { countAsSpending: true });
    expect((await ledger.transactionById("t1"))?.countAsSpending).toBe(true);
    const snapshot = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snapshot.transactions.find((t) => t.id === "t1")?.countAsSpending).toBe(true);
    expect(snapshot.transactions.find((t) => t.id === "t2")).not.toHaveProperty("countAsSpending");
  });

  it("moves with the override when a pending row posts", async () => {
    const ledger = await setup();
    await ledger.setOverride("t1", { countAsSpending: false });
    await ledger.carryOverrides([{ from: "t1", to: "t2" }]);
    expect((await ledger.transactionById("t2"))?.countAsSpending).toBe(false);
  });
});

describe("recurring decisions", () => {
  it("lists nothing at first, then saves one decision per key", async () => {
    const ledger = await setup();
    expect(await ledger.recurringDecisions()).toEqual([]);
    expect(await ledger.setRecurringDecision("gym|monthly", "rejected")).toEqual({
      streamKey: "gym|monthly",
      decision: "rejected",
      decidedAt: "2026-02-01T00:00:00Z",
    });
    await ledger.setRecurringDecision("gym|monthly", "confirmed");
    await ledger.setRecurringDecision("rent|monthly", "confirmed");
    expect(await ledger.recurringDecisions()).toEqual([
      { streamKey: "gym|monthly", decision: "confirmed", decidedAt: "2026-02-01T00:00:00Z" },
      { streamKey: "rent|monthly", decision: "confirmed", decidedAt: "2026-02-01T00:00:00Z" },
    ]);
  });
});

describe("recurring marks and detected streams", () => {
  it("splits decisions into confirmed and rejected key sets", async () => {
    const ledger = await setup();
    expect(await ledger.recurringMarks()).toEqual({ confirmed: [], rejected: [] });
    await ledger.setRecurringDecision("b", "confirmed");
    await ledger.setRecurringDecision("a", "confirmed");
    await ledger.setRecurringDecision("c", "rejected");
    expect(await ledger.recurringMarks()).toEqual({ confirmed: ["a", "b"], rejected: ["c"] });
  });

  it("stores detected streams and replaces them without touching other sources", async () => {
    const ledger = await setup();
    const stream = (id: string) => ({
      id,
      merchant: "Gym",
      cadence: "monthly" as const,
      amountCents: -3_000,
      accountId: "a1",
      categoryId: null,
      lastDate: "2026-01-01",
      nextDate: null,
    });
    await ledger.replaceRecurring("plaid", [stream("p1")]);
    await ledger.replaceRecurring("detected", [{ ...stream("d1"), merchant: "Other" }]);
    await ledger.replaceRecurring("detected", [{ ...stream("d2"), merchant: "Other" }]);
    const { recurring } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(recurring.map((r) => r.id)).toEqual(["d2", "p1"]);
  });
});

describe("a rejected stream", () => {
  it("reads as rejected so forecasts drop it and the panel can turn it back on", async () => {
    const ledger = await setup();
    const stream = {
      id: "s1",
      merchant: "Gym",
      cadence: "monthly" as const,
      amountCents: -3_000,
      accountId: "a1",
      categoryId: null,
      lastDate: "2026-01-01",
      nextDate: null,
    };
    await ledger.replaceRecurring("plaid", [stream, { ...stream, id: "s2" }]);
    await ledger.setRecurringDecision("s1", "rejected");
    await ledger.setRecurringDecision("s2", "confirmed");
    const { recurring } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(recurring).toEqual([
      { ...stream, source: "plaid", rejected: true },
      { ...stream, source: "plaid", id: "s2" },
    ]);
  });
});

describe("snapshot without recurring streams", () => {
  it("returns an empty recurring list", async () => {
    const ledger = await setup();
    expect((await ledger.snapshot("2026-01-01", "2026-12-31")).recurring).toEqual([]);
  });
});

describe("duplicate streams", () => {
  it("reach the snapshot once, keeping the bank copy", async () => {
    const ledger = await setup();
    const gym = {
      merchant: "Harbor Gym",
      cadence: "monthly" as const,
      accountId: "a1",
      categoryId: null,
      lastDate: "2026-01-01",
      nextDate: null,
    };
    await ledger.replaceRecurring("monarch", [{ ...gym, id: "monarch-77", amountCents: -4500 }]);
    await ledger.replaceRecurring("detected", [
      { ...gym, id: "harbor gym|fitness", amountCents: -4600 },
    ]);
    const { recurring } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(recurring.map((r) => r.id)).toEqual(["monarch-77"]);
  });
});
