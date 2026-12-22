import { describe, expect, it } from "vitest";
import {
  makeAccount,
  makeCategory,
  makeTransaction,
  makeBandPoint as point,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const setup = async () => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([
    makeAccount({ id: "a1", externalId: "e1" }),
    makeAccount({ id: "a2", externalId: "e2" }),
  ]);
  await ledger.upsertCategories([makeCategory()]);
  return { db, ledger };
};

const balance = (accountId: string, date: string, balanceCents: number) => ({
  accountId,
  date,
  balanceCents,
});

describe("netWorth", () => {
  const seed = async () => {
    const { ledger } = await setup();
    await ledger.upsertAccounts([
      makeAccount({ id: "a1", externalId: "e1", source: "plaid", balanceCents: 1_000 }),
      makeAccount({ id: "a2", externalId: "e2", source: "plaid", balanceCents: 0 }),
    ]);
    await ledger.upsertTransactions([
      makeTransaction({ id: "t1", date: "2026-01-05", amountCents: -300 }),
      makeTransaction({ id: "t2", date: "2026-01-06", amountCents: -50, pending: true }),
    ]);
    await ledger.recordBalances([balance("a1", "2026-01-10", 1_000)]);
    return ledger;
  };

  it("hands each own transfer to the split by account, and none to the plain series", async () => {
    const ledger = await seed();
    await ledger.upsertTransactions([
      makeTransaction({ id: "out", accountId: "a1", date: "2026-01-08", amountCents: -200 }),
      makeTransaction({ id: "in", accountId: "a2", date: "2026-01-09", amountCents: 200 }),
    ]);
    await ledger.recordBalances([balance("a1", "2026-01-01", 1_200)]);
    await ledger.recordBalances([balance("a2", "2026-01-01", 0)]);
    await ledger.replaceAutoTransferPairs([
      { id: "p", outId: "out", inId: "in", confirmed: false },
    ]);
    const split = await ledger.netWorth("2026-01-01", "2026-01-12", { perAccount: true });
    expect(split.flatMap((p) => p.transfers ?? [])).toEqual([
      {
        out: { accountId: "a1", date: "2026-01-08", cents: -200, shown: "2026-01-08", since: "" },
        into: { accountId: "a2", date: "2026-01-09", cents: 200, shown: "2026-01-09", since: "" },
      },
    ]);
    const plain = await ledger.netWorth("2026-01-01", "2026-01-12");
    expect(plain.some((p) => p.transfers)).toBe(false);
  });

  it.each([
    ["a charge beside it", [["bill", -50]], 250, "2026-01-09"],
    ["a charge that spends it", [["bill", -200]], 0, "2026-01-08"],
  ] as const)("dates a transfer by every row of its day, with %s", async (_, extra, end, shown) => {
    const ledger = await seed();
    const row = (id: string, accountId: string, amountCents: number) =>
      makeTransaction({ id, accountId, date: "2026-01-08", amountCents });
    await ledger.upsertTransactions([
      row("out", "a1", -200),
      row("in", "a2", 200),
      ...extra.map(([id, cents]) => row(id, "a2", cents)),
    ]);
    await ledger.recordBalances([balance("a1", "2026-01-01", 1_200)]);
    await ledger.recordBalances([balance("a2", "2026-01-05", 100)]);
    await ledger.recordBalances([balance("a2", "2026-01-08", end === 0 ? 100 : 50)]);
    await ledger.recordBalances([balance("a2", "2026-01-09", end === 0 ? 100 : 250)]);
    await ledger.replaceAutoTransferPairs([
      { id: "p", outId: "out", inId: "in", confirmed: false },
    ]);
    const split = await ledger.netWorth("2026-01-01", "2026-01-12", { perAccount: true });
    expect(split.flatMap((p) => p.transfers ?? []).map((t) => t.into.shown)).toEqual([shown]);
  });

  it("counts each row in one transfer only, the owner's pair first", async () => {
    const ledger = await seed();
    const row = (id: string, accountId: string, amountCents: number) =>
      makeTransaction({ id, accountId, date: "2026-01-08", amountCents });
    await ledger.upsertTransactions([
      row("out", "a1", -200),
      row("auto", "a2", 200),
      row("mine", "a2", 200),
    ]);
    await ledger.replaceAutoTransferPairs([
      { id: "a", outId: "out", inId: "auto", confirmed: false },
    ]);
    await ledger.confirmTransferPair("out", "mine");
    const split = await ledger.netWorth("2026-01-01", "2026-01-12", { perAccount: true });
    expect(split.flatMap((p) => p.transfers ?? [])).toHaveLength(1);
  });

  it("starts at the first balance by default", async () => {
    const ledger = await seed();
    expect(await ledger.netWorth("2026-01-01", "2026-01-12")).toEqual([
      point("2026-01-10", 1_000),
      point("2026-01-12", 1_000),
    ]);
  });

  it("walks settled transactions back before the first balance when backfill is on", async () => {
    const ledger = await seed();
    expect(await ledger.netWorth("2026-01-01", "2026-01-12", { backfill: true })).toEqual([
      point("2026-01-01", 1_300),
      point("2026-01-05", 1_000),
      point("2026-01-10", 1_000),
      point("2026-01-12", 1_000),
    ]);
  });

  it("ends at the current net worth from live balances", async () => {
    const ledger = await seed();
    await ledger.upsertAccounts([
      makeAccount({ id: "a1", externalId: "e1", source: "plaid", balanceCents: 1_250 }),
      makeAccount({
        id: "a2",
        externalId: "e2",
        source: "plaid",
        type: "credit",
        balanceCents: -200,
      }),
    ]);
    const series = await ledger.netWorth("2026-01-01", "2026-01-12");
    const last = series.at(-1);
    const current = (await ledger.accounts()).reduce((sum, a) => sum + a.balanceCents, 0);
    expect((last?.assetsCents ?? 0) + (last?.liabilitiesCents ?? 0)).toBe(current);
    expect(last).toEqual(point("2026-01-12", 1_250, -200));
  });

  it("keeps recorded history when the range ends before the latest balance", async () => {
    const ledger = await seed();
    await ledger.upsertAccounts([
      makeAccount({ id: "a1", externalId: "e1", source: "plaid", balanceCents: 9_999 }),
    ]);
    await ledger.recordBalances([balance("a1", "2026-01-20", 2_000)]);
    const series = await ledger.netWorth("2026-01-01", "2026-01-12");
    expect(series.at(-1)).toEqual(point("2026-01-12", 1_000));
  });

  it("leaves hidden accounts out", async () => {
    const ledger = await seed();
    await ledger.recordBalances([balance("a2", "2026-01-10", 500)]);
    await ledger.updateAccount("a2", { hidden: true });
    expect(await ledger.netWorth("2026-01-01", "2026-01-12")).toEqual([
      point("2026-01-10", 1_000),
      point("2026-01-12", 1_000),
    ]);
  });

  it("ignores net_worth_history", async () => {
    const { ledger } = await setup();
    await ledger.replaceNetWorth("monarch", [point("2026-01-05", 9_999)]);
    expect(await ledger.netWorth("2026-01-01", "2026-01-31")).toEqual([]);
  });
});

describe("account lifecycle", () => {
  it("closeAccounts sets closedOn", async () => {
    const { ledger } = await setup();
    await ledger.closeAccounts(["a1"], "2026-02-01");
    const { accounts } = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(accounts.map((a) => a.closedOn)).toEqual(["2026-02-01", undefined]);
  });
});

describe("category overrides", () => {
  it("flags rows whose category came from an override", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction({ id: "t1" }), makeTransaction({ id: "t2" })]);
    await ledger.setOverride("t1", { categoryId: "c2" });
    const rows = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(rows.find((t) => t.id === "t1")).toMatchObject({
      categoryId: "c2",
      categoryFromUser: true,
    });
    expect(rows.find((t) => t.id === "t2")?.categoryFromUser).toBeUndefined();
    const snap = await ledger.snapshot("2026-01-01", "2026-12-31");
    expect(snap.transactions.find((t) => t.id === "t1")?.categoryFromUser).toBe(true);
  });

  it("clears a category with an explicit null and keeps it cleared across upserts", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction()]);
    await ledger.setOverride("t1", { categoryId: null });
    await ledger.upsertTransactions([makeTransaction({ categoryId: "c1" })]);
    const [row] = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(row).toMatchObject({ categoryId: null, categoryFromUser: true });
    await ledger.setOverride("t1", { notes: "x" });
    const [again] = await ledger.transactions({ from: "2026-01-01", to: "2026-12-31", limit: 10 });
    expect(again?.categoryId).toBeNull();
  });

  it("looks up one transaction with overrides and tells whether a category exists", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions([makeTransaction()]);
    await ledger.setOverride("t1", { notes: "mine" });
    expect(await ledger.transactionById("t1")).toMatchObject({ id: "t1", notes: "mine" });
    expect(await ledger.transactionById("nope")).toBeNull();
    expect(await ledger.categoryExists("c1")).toBe(true);
    expect(await ledger.categoryExists("nope")).toBe(false);
  });
});

describe("transactions paging", () => {
  it("skips rows with offset", async () => {
    const { ledger } = await setup();
    await ledger.upsertTransactions(
      ["t1", "t2", "t3"].map((id, i) => makeTransaction({ id, date: `2026-01-0${i + 1}` })),
    );
    const page = await ledger.transactions({
      from: "2026-01-01",
      to: "2026-01-31",
      limit: 1,
      offset: 1,
    });
    expect(page.map((t) => t.id)).toEqual(["t2"]);
  });
});
