import type { Transaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  let n = 0;
  const store = d1Ledger(testD1(), undefined, () => `id${++n}`);
  await store.upsertAccounts([
    makeAccount(),
    makeAccount({ id: "a2", externalId: "e2", name: "Savings" }),
  ]);
  await store.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Rent" })]);
  await store.upsertTransactions([
    makeTransaction({ id: "t1", date: "2026-01-01", merchant: "Blue Bottle" }),
    makeTransaction({ id: "t2", date: "2026-01-02", accountId: "a2", amountCents: -900 }),
    makeTransaction({ id: "t3", date: "2026-01-03", counterparty: "Bottle Shop" }),
  ]);
  const app = ledgerRoutes(() => store);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { store, send };
};

const statusOf = async (call: Promise<{ status: number }>) => (await call).status;

describe("transfer pairs", () => {
  it("confirms a manual pair and deletes it", async () => {
    const { send } = await setup();
    const created = await send("POST", "/transfer-pairs", { outId: "t1", inId: "t2" });
    expect(created).toEqual({
      status: 201,
      body: { id: "manual:id1", outId: "t1", inId: "t2", confirmed: true },
    });
    expect(await statusOf(send("DELETE", "/transfer-pairs/manual:id1"))).toBe(200);
    expect(await statusOf(send("DELETE", "/transfer-pairs/manual:id1"))).toBe(404);
  });

  it.each([
    [{ outId: "t1" }, 400],
    [{ outId: "t1", inId: "t1" }, 400],
    [{ outId: "t1", inId: 5 }, 400],
    [{ outId: "t1", inId: "ghost" }, 404],
  ])("answers %j with %i", async (body, status) => {
    const { send } = await setup();
    expect(await statusOf(send("POST", "/transfer-pairs", body))).toBe(status);
  });
});

describe("payback links", () => {
  const seed = async () => {
    const ctx = await setup();
    await ctx.store.upsertCategories([makeCategory({ id: "inc", name: "Pay", kind: "income" })]);
    await ctx.store.upsertTransactions([
      makeTransaction({ id: "credit", amountCents: 2_000, categoryId: null }),
      makeTransaction({ id: "salary", amountCents: -100, categoryId: "inc" }),
      makeTransaction({ id: "uncat", amountCents: -100, categoryId: null }),
    ]);
    return ctx;
  };

  it("creates a confirmed link and replaces the payback's earlier link", async () => {
    const { store, send } = await seed();
    await send("POST", "/payback-links", { chargeId: "t2", paybackId: "credit" });
    const res = await send("POST", "/payback-links", { chargeId: "t1", paybackId: "credit" });
    expect(res).toEqual({
      status: 201,
      body: { id: "manual:id2", chargeId: "t1", paybackId: "credit", confirmed: true },
    });
    expect(((await store.snapshot("2026-01-01", "2026-12-31")).paybackLinks ?? []).length).toBe(1);
  });

  it("deletes a link once and has no confirm route", async () => {
    const { send } = await seed();
    await send("POST", "/payback-links", { chargeId: "t1", paybackId: "credit" });
    expect(await statusOf(send("POST", "/payback-links/manual:id1/confirm"))).toBe(404);
    expect(await statusOf(send("DELETE", "/payback-links/manual:id1"))).toBe(200);
    expect(await statusOf(send("DELETE", "/payback-links/manual:id1"))).toBe(404);
  });

  it.each([
    [{ chargeId: "t1" }, 400],
    [{ chargeId: "t1", paybackId: "t1" }, 400],
    [{ chargeId: "t1", paybackId: 5 }, 400],
    [{ chargeId: "credit", paybackId: "credit" }, 400],
    [{ chargeId: "credit", paybackId: "t1" }, 400],
    [{ chargeId: "t1", paybackId: "t2" }, 400],
    [{ chargeId: "salary", paybackId: "credit" }, 400],
    [{ chargeId: "uncat", paybackId: "credit" }, 400],
    [{ chargeId: "ghost", paybackId: "credit" }, 404],
    [{ chargeId: "t1", paybackId: "ghost" }, 404],
  ])("answers %j with %i", async (body, status) => {
    const { send } = await seed();
    expect(await statusOf(send("POST", "/payback-links", body))).toBe(status);
  });
});

describe("tags", () => {
  it("creates, lists, renames, deletes", async () => {
    const { send } = await setup();
    expect(await send("POST", "/tags", { name: "Trip" })).toEqual({
      status: 201,
      body: { id: "manual:id1", name: "Trip" },
    });
    expect((await send("GET", "/tags")).body).toEqual([{ id: "manual:id1", name: "Trip" }]);
    expect((await send("PATCH", "/tags/manual:id1", { name: "Holiday" })).body).toEqual({
      id: "manual:id1",
      name: "Holiday",
    });
    expect(await statusOf(send("DELETE", "/tags/manual:id1"))).toBe(200);
    expect(await statusOf(send("DELETE", "/tags/manual:id1"))).toBe(404);
    expect(await statusOf(send("PATCH", "/tags/nope", { name: "x" }))).toBe(404);
  });

  it.each([{}, { name: "" }, { name: "x".repeat(201) }, { name: "a", other: 1 }])(
    "rejects tag body %j",
    async (body) => {
      const { send } = await setup();
      expect(await statusOf(send("POST", "/tags", body))).toBe(400);
    },
  );

  it("names the problem for a tag name over 30 characters", async () => {
    const { send } = await setup();
    await send("POST", "/tags", { name: "Trip" });
    const long = { name: "x".repeat(31) };
    for (const res of [send("POST", "/tags", long), send("PATCH", "/tags/manual:id1", long)]) {
      const { body } = await res;
      expect(body).toEqual({ error: "Use 30 characters or fewer" });
    }
  });

  it("rejects a duplicate name", async () => {
    const { send } = await setup();
    await send("POST", "/tags", { name: "Trip" });
    expect(await statusOf(send("POST", "/tags", { name: "Trip" }))).toBe(400);
  });

  it("sets a transaction's tags and returns it", async () => {
    const { send } = await setup();
    await send("POST", "/tags", { name: "Trip" });
    const res = await send("PUT", "/transactions/t1/tags", { tagIds: ["manual:id1"] });
    expect(res.body).toMatchObject({ id: "t1", tagIds: ["manual:id1"] });
    expect(await statusOf(send("PUT", "/transactions/nope/tags", { tagIds: [] }))).toBe(404);
    expect(await statusOf(send("PUT", "/transactions/t1/tags", { tagIds: ["ghost"] }))).toBe(400);
    expect(await statusOf(send("PUT", "/transactions/t1/tags", { tagIds: "x" }))).toBe(400);
  });
});

describe("transaction search", () => {
  const ids = async (send: Awaited<ReturnType<typeof setup>>["send"], query: string) =>
    ((await send("GET", `/transactions?${query}`)).body as Transaction[]).map((t) => t.id);

  it("searches text, accounts, amounts and tags without a date range", async () => {
    const { send } = await setup();
    await send("POST", "/tags", { name: "Trip" });
    await send("PUT", "/transactions/t2/tags", { tagIds: ["manual:id1"] });
    expect(await ids(send, "text=bottle")).toEqual(["t3", "t1"]);
    expect(await ids(send, "accountId=a2")).toEqual(["t2"]);
    expect(await ids(send, "tagId=manual:id1")).toEqual(["t2"]);
    expect(await ids(send, "minCents=500&maxCents=1000")).toEqual(["t2"]);
    expect(await ids(send, "direction=out&minCents=500&maxCents=1000")).toEqual(["t2"]);
    expect(await ids(send, "direction=in&minCents=500&maxCents=1000")).toEqual([]);
    expect(await ids(send, "categoryId=c1&reviewed=false&from=2026-01-02&to=2026-01-03")).toEqual([
      "t3",
      "t2",
    ]);
  });

  it("matches every account id behind a merged account entry", async () => {
    const { store, send } = await setup();
    await store.upsertAccounts([
      makeAccount({
        id: "m1",
        externalId: "xm",
        source: "monarch",
        name: "Checking (...1234)",
        mask: "1234",
      }),
      makeAccount({
        id: "p1",
        externalId: "xp",
        source: "plaid",
        name: "CHECKING 1234",
        mask: "1234",
      }),
    ]);
    await store.upsertTransactions([
      makeTransaction({ id: "tm", accountId: "m1", date: "2026-02-01" }),
      makeTransaction({ id: "tp", accountId: "p1", date: "2026-02-02" }),
    ]);
    expect((await ids(send, "accountId=m1")).sort()).toEqual(["tm", "tp"]);
    expect((await ids(send, "accountId=p1")).sort()).toEqual(["tm", "tp"]);
    expect(await ids(send, "accountId=a2")).toEqual(["t2"]);
  });

  it.each([
    "minCents=abc",
    "maxCents=1.5",
    "direction=sideways",
    "reviewed=maybe",
    "unmatched=maybe",
    "from=2026-01-01",
    `text=${"x".repeat(201)}`,
    `${Array.from({ length: 51 }, () => "accountId=a1").join("&")}`,
  ])("rejects %s", async (query) => {
    const { send } = await setup();
    expect(await statusOf(send("GET", `/transactions?${query}`))).toBe(400);
  });
});

describe("saved filters", () => {
  it("creates, lists, patches and deletes", async () => {
    const { send } = await setup();
    const created = await send("POST", "/saved-filters", {
      name: "Big",
      query: { minCents: -5_000, text: "x" },
    });
    expect(created).toEqual({
      status: 201,
      body: { id: "manual:id1", name: "Big", query: { minCents: -5_000, text: "x" } },
    });
    expect((await send("GET", "/saved-filters")).body).toHaveLength(1);
    expect(
      (await send("PATCH", "/saved-filters/manual:id1", { name: "Large" })).body,
    ).toMatchObject({
      name: "Large",
      query: { minCents: -5_000, text: "x" },
    });
    expect(await statusOf(send("PATCH", "/saved-filters/nope", { name: "x" }))).toBe(404);
    expect(await statusOf(send("DELETE", "/saved-filters/manual:id1"))).toBe(200);
    expect(await statusOf(send("DELETE", "/saved-filters/manual:id1"))).toBe(404);
  });

  it.each([
    { name: "x" },
    { name: "x", query: { bogus: 1 } },
    { name: "x", query: { minCents: 1.5 } },
    { name: "x", query: { tagIds: [1] } },
    { name: "x", query: { reviewed: "yes" } },
  ])("rejects %j", async (body) => {
    const { send } = await setup();
    expect(await statusOf(send("POST", "/saved-filters", body))).toBe(400);
  });
});

describe("budget settings", () => {
  const settings = {
    savingsTargetCents: 50_000,
    offCategoryIds: ["c2"],
    sinkingFunds: [{ categoryId: "c2", targetCents: 120_000, dueDate: "2026-12-01" }],
  };

  it("gets defaults and saves the whole object", async () => {
    const { send } = await setup();
    expect((await send("GET", "/budget-settings")).body).toEqual({
      savingsTargetCents: 0,
      offCategoryIds: [],
      sinkingFunds: [],
    });
    expect(await send("PUT", "/budget-settings", settings)).toEqual({
      status: 200,
      body: settings,
    });
    expect((await send("GET", "/budget-settings")).body).toEqual(settings);
  });

  it("accepts an optional buffer target", async () => {
    const { send } = await setup();
    const withBuffer = { ...settings, bufferTargetCents: 500_000 };
    expect(await send("PUT", "/budget-settings", withBuffer)).toEqual({
      status: 200,
      body: withBuffer,
    });
    expect((await send("GET", "/budget-settings")).body).toEqual(withBuffer);
    expect(
      await statusOf(send("PUT", "/budget-settings", { ...settings, bufferTargetCents: -5 })),
    ).toBe(400);
    expect(
      await statusOf(send("PUT", "/budget-settings", { ...settings, bufferTargetCents: "x" })),
    ).toBe(400);
  });

  it.each([
    { ...settings, savingsTargetCents: -1 },
    { ...settings, offCategoryIds: ["ghost"] },
    { ...settings, sinkingFunds: [{ categoryId: "ghost", targetCents: 1, dueDate: "2026-12-01" }] },
    { ...settings, sinkingFunds: [{ categoryId: "c2", targetCents: 1, dueDate: "2026-13-01" }] },
    { ...settings, sinkingFunds: Array.from({ length: 51 }, () => settings.sinkingFunds[0]) },
    { savingsTargetCents: 1 },
  ])("rejects %j", async (body) => {
    const { send } = await setup();
    expect(await statusOf(send("PUT", "/budget-settings", body))).toBe(400);
  });
});

describe("view settings", () => {
  const chosen = { spendingChart: "difference", compareTo: "previous" };

  it("starts at the defaults, then round trips", async () => {
    const { send, store } = await setup();
    expect((await store.snapshot("2026-01-01", "2026-12-31")).viewSettings).toEqual({
      spendingChart: "flexible",
      compareTo: "usual",
    });
    expect(await send("PUT", "/view-settings", chosen)).toEqual({ status: 200, body: chosen });
    expect((await store.snapshot("2026-01-01", "2026-12-31")).viewSettings).toEqual(chosen);
    const next = { spendingChart: "difference", compareTo: "lastYear" };
    expect((await send("PUT", "/view-settings", next)).body).toEqual(next);
    expect((await store.snapshot("2026-01-01", "2026-12-31")).viewSettings).toEqual(next);
  });

  it.each([
    { spendingChart: "difference" },
    { ...chosen, spendingChart: "pie" },
    { ...chosen, compareTo: "yesterday" },
    { ...chosen, extra: 1 },
  ])("rejects %j", async (body) => {
    const { send } = await setup();
    expect(await statusOf(send("PUT", "/view-settings", body))).toBe(400);
  });
});

describe("copy previous budget", () => {
  it("copies into an empty month and returns the lines", async () => {
    const { send } = await setup();
    await send("PUT", "/budget/2025-12/c1", { plannedCents: 100 });
    const res = await send("POST", "/budget/2026-01/copy-previous");
    expect(res).toEqual({
      status: 200,
      body: [{ month: "2026-01", categoryId: "c1", plannedCents: 100, rolloverCents: 0 }],
    });
    expect(await statusOf(send("POST", "/budget/2026-13/copy-previous"))).toBe(400);
  });
});
