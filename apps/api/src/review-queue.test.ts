import { reviewQueue } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../test/builders.ts";
import { testD1 } from "../test/d1.ts";
import { d1Ledger } from "./db/ledger.ts";

const setup = async () => {
  const ledger = d1Ledger(testD1());
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Coffee" })]);
  return ledger;
};

const queued = async (ledger: Awaited<ReturnType<typeof setup>>) => {
  const snapshot = await ledger.snapshot("2026-01-01", "2026-12-31");
  return reviewQueue({ ...snapshot, asOf: "2026-01-31" }).map((i) => i.transaction.id);
};

const bankRow = (over: Parameters<typeof makeTransaction>[0] = {}) =>
  makeTransaction({ categoryConfidence: "low", reviewed: false, ...over });

describe("review queue on the ledger", () => {
  it("lists low and unknown confidence provider rows and skips settled ones", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([
      bankRow({ id: "low", date: "2026-01-12" }),
      bankRow({ id: "unknown", date: "2026-01-11", categoryConfidence: "unknown" }),
      bankRow({ id: "high", date: "2026-01-10", categoryConfidence: "high" }),
      bankRow({ id: "pending", date: "2026-01-09", pending: true }),
    ]);
    expect(await queued(ledger)).toEqual(["low", "unknown", "high"]);
  });

  it("keeps a low confidence row queued after the user sets its category", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([bankRow({ id: "t1" })]);
    await ledger.setOverride("t1", { categoryId: "c2" });
    expect(await queued(ledger)).toEqual(["t1"]);
  });

  it.each([
    ["confirm", { reviewed: true }],
    ["recategorize", { categoryId: "c2", reviewed: true }],
    ["exclude", { countAsSpending: false, reviewed: true }],
    ["mark reviewed", { reviewed: true }],
  ] as const)(
    "%s removes the row and a re-sync with a new confidence keeps it out",
    async (_, patch) => {
      const ledger = await setup();
      await ledger.upsertTransactions([
        bankRow({ id: "t1" }),
        bankRow({ id: "t2", date: "2026-01-11" }),
      ]);
      await ledger.setOverride("t1", patch);
      expect(await queued(ledger)).toEqual(["t2"]);
      await ledger.upsertTransactions([
        bankRow({ id: "t1", categoryConfidence: "unknown", merchant: "Corner Market Co" }),
        bankRow({ id: "t2", date: "2026-01-11", categoryConfidence: "low", merchant: "Other" }),
      ]);
      expect(await queued(ledger)).toEqual(["t2"]);
      await ledger.upsertTransactions([bankRow({ id: "t1", categoryConfidence: "low" })]);
      expect(await queued(ledger)).toEqual(["t2"]);
    },
  );

  it("keeps one queue entry when a pending row posts under a new id", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([bankRow({ id: "pend", pending: true })]);
    expect(await queued(ledger)).toEqual([]);
    await ledger.upsertTransactions([bankRow({ id: "posted" })]);
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    await ledger.removeTransactions(["pend"]);
    expect(await queued(ledger)).toEqual(["posted"]);
  });

  it("keeps a reviewed pending row out after it posts", async () => {
    const ledger = await setup();
    await ledger.upsertTransactions([bankRow({ id: "pend", pending: true })]);
    await ledger.setOverride("pend", { reviewed: true });
    await ledger.upsertTransactions([bankRow({ id: "posted" })]);
    await ledger.carryOverrides([{ from: "pend", to: "posted" }]);
    await ledger.removeTransactions(["pend"]);
    expect(await queued(ledger)).toEqual([]);
  });
});
