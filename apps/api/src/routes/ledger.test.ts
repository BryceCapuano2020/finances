import { type Snapshot, type Transaction, withoutTransactions } from "@finances/core";
import { describe, expect, it, vi } from "vitest";
import {
  makeAccount,
  makeCategory,
  makeInsight,
  makeStream,
  makeTransaction as txn,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const insight = makeInsight({
  kind: "data_hygiene",
  severity: "info",
  figures: [],
  subjectIds: [],
});

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Rent" })]);
  await store.upsertTransactions([
    txn(),
    txn({ id: "t2", date: "2026-01-20" }),
    txn({ id: "t3", date: "2026-03-01" }),
  ]);
  const app = ledgerRoutes(() => store);
  const get = (path: string) => app.request(path);
  const send = (method: string, path: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
  return { store, get, send };
};

describe("GET /accounts", () => {
  it("lists accounts", async () => {
    const { get } = await setup();
    const res = await get("/accounts");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject([{ id: "a1", name: "Everyday Checking" }]);
  });
});

describe("GET /transactions", () => {
  it("filters by date and defaults the limit", async () => {
    const { get } = await setup();
    const res = await get("/transactions?from=2026-01-01&to=2026-01-31");
    const body = (await res.json()) as Transaction[];
    expect(body.map((t) => t.id)).toEqual(["t2", "t1"]);
  });

  it("applies accountId and limit", async () => {
    const { get } = await setup();
    const res = await get("/transactions?from=2026-01-01&to=2026-12-31&accountId=a1&limit=1");
    expect(((await res.json()) as Transaction[]).map((t) => t.id)).toEqual(["t3"]);
    const none = await get("/transactions?from=2026-01-01&to=2026-12-31&accountId=zz");
    expect(await none.json()).toEqual([]);
  });

  it.each([
    "/transactions?from=2026-1-01&to=2026-01-31",
    "/transactions?from=2026-02-30&to=2026-03-31",
    "/transactions?from=2026-01-01",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=0",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=501",
    "/transactions?from=2026-01-01&to=2026-01-31&limit=abc",
    "/transactions?from=2026-02-01&to=2026-01-01",
  ])("rejects %s with 400", async (path) => {
    const { get } = await setup();
    expect((await get(path)).status).toBe(400);
  });

  it("accepts the maximum limit", async () => {
    const { get } = await setup();
    expect((await get("/transactions?from=2026-01-01&to=2026-01-31&limit=500")).status).toBe(200);
  });
});

describe("categoryFromUser on PATCH", () => {
  it("is refused without categoryId, single and bulk, and changes nothing", async () => {
    const { get, send } = await setup();
    const before = await (await get("/transactions?from=2026-01-01&to=2026-03-31")).json();
    const single = await send("PATCH", "/transactions/t1", { categoryFromUser: true });
    const bulk = await send("PATCH", "/transactions", {
      ids: ["t1"],
      set: { categoryFromUser: true },
    });
    expect([single.status, bulk.status]).toEqual([400, 400]);
    expect(await (await get("/transactions?from=2026-01-01&to=2026-03-31")).json()).toEqual(before);
  });

  it("restores a rule category with the flag cleared when sent with categoryId", async () => {
    const { get, send } = await setup();
    await send("PATCH", "/transactions/t1", { categoryId: "c2" });
    const res = await send("PATCH", "/transactions/t1", {
      categoryId: "c1",
      categoryFromUser: false,
    });
    expect(res.status).toBe(200);
    const row = (
      (await (await get("/transactions?from=2026-01-01&to=2026-03-31")).json()) as Transaction[]
    ).find((t) => t.id === "t1");
    expect(row).toMatchObject({ categoryId: "c1" });
    expect(row?.categoryFromUser).toBeUndefined();
  });
});

describe("PATCH /transactions", () => {
  it("recategorizes several rows through the change log", async () => {
    const { get, send, store } = await setup();
    const res = await send("PATCH", "/transactions", {
      ids: ["t1", "t2"],
      set: { categoryId: "c2" },
    });
    expect(res.status).toBe(200);
    const list = (await (
      await get("/transactions?from=2026-01-01&to=2026-03-31")
    ).json()) as Transaction[];
    expect(
      list
        .filter((t) => t.categoryId === "c2")
        .map((t) => t.id)
        .sort(),
    ).toEqual(["t1", "t2"]);
    expect((await store.changes(null, 10)).batches.length).toBeGreaterThan(0);
  });

  it("undoes the returned batch and restores the categories", async () => {
    const { get, send } = await setup();
    const before = (await (
      await get("/transactions?from=2026-01-01&to=2026-03-31")
    ).json()) as Transaction[];
    const res = await send("PATCH", "/transactions", {
      ids: ["t1", "t2"],
      set: { categoryId: "c2" },
    });
    const { changeId } = (await res.json()) as { changeId: string };
    expect(changeId).toBeTruthy();
    expect((await send("POST", `/changes/${changeId}/undo`)).status).toBe(200);
    const after = (await (
      await get("/transactions?from=2026-01-01&to=2026-03-31")
    ).json()) as Transaction[];
    expect(after.map((t) => [t.id, t.categoryId])).toEqual(before.map((t) => [t.id, t.categoryId]));
  });

  it("returns 404 for an unknown id and 400 for a bad body", async () => {
    const { send } = await setup();
    expect(
      (await send("PATCH", "/transactions", { ids: ["nope"], set: { notes: "x" } })).status,
    ).toBe(404);
    expect((await send("PATCH", "/transactions", { ids: [], set: {} })).status).toBe(400);
  });
});

describe("PATCH /transactions with accounts and per-row updates", () => {
  it("moves rows between accounts", async () => {
    const { store, send } = await setup();
    await store.upsertAccounts([
      makeAccount({ id: "a2", source: "manual", externalId: "x2", name: "Cash" }),
      makeAccount({ id: "a3", source: "plaid", externalId: "x3", name: "Card" }),
    ]);
    const moved = await send("PATCH", "/transactions", { ids: ["t1"], set: {}, account: "a2" });
    expect(moved.status).toBe(200);
    expect((await store.transactionById("t1"))?.accountId).toBe("a2");
    const fed = await send("PATCH", "/transactions", { ids: ["t2"], set: {}, account: "a3" });
    expect(fed.status).toBe(200);
  });

  it("sets a different note on each row", async () => {
    const { store, send } = await setup();
    const res = await send("PATCH", "/transactions", {
      updates: [
        { id: "t1", set: { notes: "one" } },
        { id: "t2", set: { notes: "two" } },
      ],
    });
    expect(res.status).toBe(200);
    expect((await store.transactionById("t2"))?.notes).toBe("two");
  });
});

describe("DELETE /transactions", () => {
  it("deletes rows, refuses linked rows, and undoes", async () => {
    const { store, send } = await setup();
    await store.createPaybackLink("t1", "t2");
    const linked = await send("DELETE", "/transactions", { ids: ["t2"] });
    expect(linked.status).toBe(409);
    expect(await linked.json()).toMatchObject({ code: "linked_row" });
    const res = await send("DELETE", "/transactions", { ids: ["t2"], unlink: true });
    expect(res.status).toBe(200);
    expect(await store.transactionById("t2")).toBeNull();
    const { changeId } = (await res.json()) as { changeId: string };
    expect((await send("POST", `/changes/${changeId}/undo`)).status).toBe(200);
    expect(await store.transactionById("t2")).not.toBeNull();
    expect((await send("DELETE", "/transactions", { ids: ["nope"] })).status).toBe(404);
    expect((await send("DELETE", "/transactions", {})).status).toBe(400);
  });
});

describe("DELETE /transactions from the charge panel", () => {
  const range = "from=2026-01-01&to=2026-12-31";

  it("Undo brings the row back with its category, notes, tags, split and links", async () => {
    const { store, get, send } = await setup();
    const tag = (await (await send("POST", "/tags", { name: "trip" })).json()) as { id: string };
    await send("PATCH", "/transactions/t2", { categoryId: "c2", notes: "mine" });
    await send("PUT", "/transactions/t2/tags", { tagIds: [tag.id] });
    await send("PUT", "/transactions/t2/split", {
      lines: [{ categoryId: "c1", amountCents: -100 }, { categoryId: "c2" }],
    });
    await store.createPaybackLink("t1", "t2");
    const before = await (await get(`/snapshot?${range}`)).json();
    const res = await send("DELETE", "/transactions", { ids: ["t2"], unlink: true });
    const { changeId } = (await res.json()) as { changeId: string };
    await send("POST", `/changes/${changeId}/undo`);
    expect(await (await get(`/snapshot?${range}`)).json()).toEqual(before);
  });

  it("leaves the rows the panel showed while the Undo toast was up", async () => {
    const { store, get, send } = await setup();
    await store.createPaybackLink("t1", "t2");
    const read = async () => (await (await get(`/snapshot?${range}`)).json()) as Snapshot;
    const shown = withoutTransactions(await read(), new Set(["t1"]));
    await send("DELETE", "/transactions", { ids: ["t1"], unlink: true });
    const after = await read();
    expect(after.transactions).toEqual(shown.transactions);
    expect(after.paybackLinks ?? []).toEqual(shown.paybackLinks);
  });

  it("keeps a deleted imported row gone when its history is imported again", async () => {
    const { store, get, send } = await setup();
    const imported = txn({ id: "monarch:r", date: "2026-01-21" });
    await store.upsertTransactions([imported]);
    await send("DELETE", "/transactions", { ids: [imported.id], unlink: true });
    await store.upsertTransactions([imported]);
    const rows = (await (await get(`/transactions?${range}`)).json()) as Transaction[];
    expect(rows.map((t) => t.id)).not.toContain(imported.id);
  });
});

describe("PATCH /transactions/:id", () => {
  it("writes an override that shows up in reads", async () => {
    const { get, send } = await setup();
    const res = await send("PATCH", "/transactions/t1", {
      categoryId: "c2",
      notes: "mine",
      reviewed: true,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      id: "t1",
      categoryId: "c2",
      categoryFromUser: true,
      notes: "mine",
      reviewed: true,
    });
    const list = (await (
      await get("/transactions?from=2026-01-01&to=2026-01-31")
    ).json()) as Transaction[];
    expect(list.find((t) => t.id === "t1")).toMatchObject({
      categoryId: "c2",
      notes: "mine",
      reviewed: true,
    });
  });

  it("returns 404 for an unknown transaction", async () => {
    const { send } = await setup();
    expect((await send("PATCH", "/transactions/nope", { notes: "x" })).status).toBe(404);
  });

  it("clears the category with null", async () => {
    const { send } = await setup();
    const res = await send("PATCH", "/transactions/t1", { categoryId: null });
    expect(await res.json()).toMatchObject({ categoryId: null, categoryFromUser: true });
  });

  it.each([
    { notes: 5 },
    { notes: "x".repeat(2_001) },
    { reviewed: "yes" },
    { categoryId: 3 },
    {},
    { other: 1 },
  ])("rejects body #%# with 400", async (body) => {
    const { send } = await setup();
    expect((await send("PATCH", "/transactions/t1", body)).status).toBe(400);
  });

  it("rejects a date after today with 400", async () => {
    const { send } = await setup();
    const res = await send("PATCH", "/transactions/t1", { date: "2099-01-01" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "date cannot be after today" });
  });

  it("counts today in the app time zone at the boundary hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-11T03:00:00Z"));
    try {
      const { store } = await setup();
      const app = ledgerRoutes(() => store);
      const patch = (date: string) =>
        app.request(
          "/transactions/t1",
          {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ date }),
          },
          { APP_TIME_ZONE: "America/Los_Angeles" },
        );
      expect((await patch("2026-01-11")).status).toBe(400);
      expect((await patch("2026-01-10")).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects invalid json with 400", async () => {
    const { store } = await setup();
    const res = await ledgerRoutes(() => store).request("/transactions/t1", {
      method: "PATCH",
      body: "{",
    });
    expect(res.status).toBe(400);
  });
});

describe("PATCH with a category that does not exist", () => {
  it.each([
    ["/transactions/t1", { categoryId: "nope" }],
    ["/transactions/t1", { categoryId: "c".repeat(20_000) }],
    ["/transactions", { ids: ["t1"], set: { categoryId: "nope" } }],
    [
      "/transactions",
      {
        updates: [
          { id: "t1", set: { categoryId: "c2" } },
          { id: "t2", set: { categoryId: "nope" } },
        ],
      },
    ],
  ])("refuses %s and writes nothing (%#)", async (path, body) => {
    const { send, store } = await setup();
    const before = await store.transactionById("t1");
    const res = await send("PATCH", path, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "category not found" });
    expect(await store.transactionById("t1")).toEqual(before);
  });

  it("still clears a category with null", async () => {
    const { send } = await setup();
    expect((await send("PATCH", "/transactions/t1", { categoryId: null })).status).toBe(200);
  });
});

describe("PATCH /transactions with a category and bad ids", () => {
  const set = { categoryId: "c1" };

  it.each([[1], [null], [["a"]], [{}], [true], [""]])("rejects the id %j", async (id) => {
    const { send } = await setup();
    const res = await send("PATCH", "/transactions", { ids: [id], set });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "ids must list transaction ids" });
  });

  it.each([{ set }, { id: 1, set }, { id: {}, set }])(
    "rejects the update %j, even next to a split row",
    async (bad) => {
      const { send, get } = await setup();
      const lines = [{ categoryId: "c1", amountCents: -1_000 }, { categoryId: "c2" }];
      expect((await send("PUT", "/transactions/t1/split", { lines })).status).toBe(200);
      const before = await (await get("/transactions")).json();
      const res = await send("PATCH", "/transactions", { updates: [{ id: "t1", set }, bad] });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "each update needs an id" });
      expect(await (await get("/transactions")).json()).toEqual(before);
    },
  );
});

describe("PUT /transactions/:id/split", () => {
  it("keeps the error short for a long category id", async () => {
    const { send } = await setup();
    const res = await send("PUT", "/transactions/t1/split", {
      lines: [{ categoryId: "x".repeat(5000), amountCents: -5000 }],
    });
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json()).length).toBeLessThan(300);
  });

  const lines = [{ categoryId: "c1", amountCents: -1_000 }, { categoryId: "c2" }];

  it("splits a row and returns it with its lines", async () => {
    const { send } = await setup();
    const res = await send("PUT", "/transactions/t1/split", { lines });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Transaction;
    expect(body.splits?.map((l) => l.categoryId)).toEqual(["c1", "c2"]);
  });

  it("refuses a bank row's amount, a short sum and an unknown row", async () => {
    const { send } = await setup();
    const amount = await send("PUT", "/transactions/t1/split", { amountCents: -1 });
    expect(amount.status).toBe(400);
    expect(await amount.json()).toMatchObject({ error: expect.stringContaining("Bank rows") });
    const short = await send("PUT", "/transactions/t1/split", {
      lines: [
        { categoryId: "c1", amountCents: -1 },
        { categoryId: "c2", amountCents: -1 },
      ],
    });
    expect(await short.json()).toMatchObject({ code: "amount_mismatch" });
    expect((await send("PUT", "/transactions/nope/split", { lines })).status).toBe(404);
  });

  it("refuses lines that are not objects with 400", async () => {
    const { send } = await setup();
    for (const bad of [[null], [1], ["x"], [[]]]) {
      expect((await send("PUT", "/transactions/t1/split", { lines: bad })).status).toBe(400);
    }
  });

  it("refuses a wrong-sign or off-total split with difference_cents", async () => {
    const { send } = await setup();
    const res = await send("PUT", "/transactions/t1/split", {
      lines: [{ categoryId: "c1", amountCents: 500 }, { categoryId: "c2" }],
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "amount_mismatch",
      difference_cents: expect.any(Number),
    });
  });

  it("rescales the lines when a manual amount changes", async () => {
    const { store, send } = await setup();
    await store.upsertAccounts([makeAccount({ id: "m", source: "manual", externalId: "m" })]);
    await store.upsertTransactions([txn({ id: "m1", accountId: "m", amountCents: -2_000 })]);
    await send("PUT", "/transactions/m1/split", {
      lines: [{ categoryId: "c1", amountCents: -1_500 }, { categoryId: "c2" }],
    });
    const res = await send("PUT", "/transactions/m1/split", { amountCents: -1_000 });
    expect(((await res.json()) as Transaction).splits?.map((l) => l.amountCents)).toEqual([
      -750, -250,
    ]);
  });

  it.each([500, 0])("drops a split cleanly when the amount becomes %i", async (amount) => {
    const { store, send } = await setup();
    await store.upsertAccounts([makeAccount({ id: "m", source: "manual", externalId: "m" })]);
    await store.upsertTransactions([txn({ id: "m1", accountId: "m", amountCents: -2_000 })]);
    await send("PUT", "/transactions/m1/split", {
      lines: [{ categoryId: "c1", amountCents: -1_500 }, { categoryId: "c2" }],
    });
    const res = await send("PUT", "/transactions/m1/split", { amountCents: amount });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Transaction;
    expect(body.amountCents).toBe(amount);
    expect(body.splits).toBeUndefined();
  });

  it("changes a manual row's amount", async () => {
    const { store, send } = await setup();
    await store.upsertAccounts([makeAccount({ id: "m", source: "manual", externalId: "m" })]);
    await store.upsertTransactions([txn({ id: "m1", accountId: "m" })]);
    const res = await send("PUT", "/transactions/m1/split", { amountCents: -4_321 });
    expect(((await res.json()) as Transaction).amountCents).toBe(-4_321);
  });
});

describe("GET /snapshot", () => {
  it("returns the snapshot for the range", async () => {
    const { get } = await setup();
    const res = await get("/snapshot?from=2026-01-01&to=2026-01-31");
    const body = (await res.json()) as { asOf: string; transactions: Transaction[] };
    expect(body.asOf).toBe("2026-01-31");
    expect(body.transactions).toHaveLength(2);
  });

  it("sends no stored streams, so an old client shows no stale bill", async () => {
    const { store, get } = await setup();
    await store.replaceRecurring("monarch", [makeStream()]);
    const res = await get("/snapshot?from=2026-01-01&to=2026-01-31");
    expect(((await res.json()) as Snapshot).recurring).toEqual([]);
  });

  it("rejects bad dates", async () => {
    const { get } = await setup();
    expect((await get("/snapshot?from=x&to=2026-01-31")).status).toBe(400);
  });
});

describe("insights", () => {
  it("lists insights and dismisses by key", async () => {
    const { store, get, send } = await setup();
    await store.saveInsights([insight]);
    expect(await (await get("/insights")).json()).toEqual([insight]);
    expect((await send("POST", "/insights/k1/dismiss")).status).toBe(200);
    expect(await (await get("/insights")).json()).toEqual([]);
  });

  it("returns 404 when dismissing an unknown key", async () => {
    const { send } = await setup();
    expect((await send("POST", "/insights/nope/dismiss")).status).toBe(404);
  });
});

describe("GET /sync-status", () => {
  it("returns last sync per source", async () => {
    const { store, get } = await setup();
    const run = {
      source: "plaid" as const,
      startedAt: "s",
      finishedAt: "f",
      ok: true,
      counts: { transactions: 2 },
    };
    await store.recordSync(run);
    const body = await (await get("/sync-status")).json();
    expect(body).toEqual({ plaid: run });
    expect(Object.keys(body as object)).toEqual(["plaid"]);
  });
});

describe("GET /net-worth", () => {
  it("returns points in range", async () => {
    const { store, get } = await setup();
    await store.upsertAccounts([
      makeAccount({ balanceCents: 100 }),
      makeAccount({ id: "a2", externalId: "e2", type: "credit", balanceCents: -10 }),
    ]);
    await store.recordBalances([
      { accountId: "a1", date: "2026-01-01", balanceCents: 100 },
      { accountId: "a2", date: "2026-01-01", balanceCents: -10 },
      { accountId: "a1", date: "2026-05-01", balanceCents: 200 },
    ]);
    const bands = {
      cashCents: 100,
      investmentsCents: 0,
      otherCents: 0,
      assetsCents: 100,
      liabilitiesCents: -10,
    };
    const res = await get("/net-worth?from=2026-01-01&to=2026-02-01");
    expect(await res.json()).toEqual([
      { ...bands, date: "2026-01-01" },
      { ...bands, date: "2026-02-01" },
    ]);
  });

  it("turns backfill on with backfill=1", async () => {
    const { store, get } = await setup();
    await store.upsertAccounts([makeAccount({ source: "plaid" })]);
    await store.recordBalances([{ accountId: "a1", date: "2026-01-20", balanceCents: 100 }]);
    const query = "/net-worth?from=2026-01-01&to=2026-01-31";
    expect(((await (await get(query)).json()) as unknown[]).length).toBe(2);
    expect(((await (await get(`${query}&backfill=1`)).json()) as unknown[]).length).toBeGreaterThan(
      2,
    );
  });

  it("rejects bad dates", async () => {
    const { get } = await setup();
    expect((await get("/net-worth?from=x&to=2026-01-31")).status).toBe(400);
  });
});

describe("paging, caps and errors", () => {
  it("pages transactions with offset", async () => {
    const { get } = await setup();
    const res = await get("/transactions?from=2026-01-01&to=2026-12-31&limit=1&offset=1");
    expect(((await res.json()) as Transaction[]).map((t) => t.id)).toEqual(["t2"]);
    expect((await get("/transactions?from=2026-01-01&to=2026-12-31&offset=-1")).status).toBe(400);
  });

  describe("keyset paging with before", () => {
    const range = "from=2026-01-01&to=2026-12-31";
    const seed = async () => {
      const ctx = await setup();
      await ctx.store.upsertTransactions(
        Array.from({ length: 12 }, (_, i) =>
          txn({
            id: `p${String(i).padStart(2, "0")}`,
            date: `2026-05-${String((i >> 1) + 1).padStart(2, "0")}`,
          }),
        ),
      );
      const ids = async (path: string) =>
        ((await (await ctx.get(path)).json()) as Transaction[]).map((t) => t.id);
      const cursor = (t: Transaction) => encodeURIComponent(`${t.date}|${t.id}`);
      const page = async (before?: Transaction) =>
        (await (
          await ctx.get(
            `/transactions?${range}&limit=5${before ? `&before=${cursor(before)}` : ""}`,
          )
        ).json()) as Transaction[];
      return { ...ctx, ids, page };
    };

    it("pages the same rows as offset on a static set", async () => {
      const { ids, page } = await seed();
      const byOffset = await ids(`/transactions?${range}&limit=500`);
      const rows: Transaction[] = [];
      for (let next = await page(); next.length; next = await page(rows.at(-1))) rows.push(...next);
      expect(rows.map((t) => t.id)).toEqual(byOffset);
    });

    it("stays correct when rows are inserted or deleted between pages", async () => {
      const { store, ids, page, send } = await seed();
      const everything = await ids(`/transactions?${range}&limit=500`);
      const first = await page();
      await store.upsertTransactions([txn({ id: "new-top", date: "2026-12-01" })]);
      const gone = first[1];
      await send("DELETE", "/transactions", { ids: [gone?.id] });
      const second = await page(first.at(-1));
      expect(second.map((t) => t.id)).toEqual(everything.slice(5, 10));
    });

    it("rejects a malformed cursor", async () => {
      const { get } = await seed();
      expect((await get(`/transactions?${range}&before=nope`)).status).toBe(400);
    });
  });

  it("caps snapshot ranges at 731 days", async () => {
    const { get } = await setup();
    expect((await get("/snapshot?from=2024-01-01&to=2025-12-31")).status).toBe(200);
    const res = await get("/snapshot?from=2024-01-01&to=2026-01-02");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it("reads all of history when no from is given", async () => {
    const { get } = await setup();
    expect((await get("/snapshot?to=2026-01-02")).status).toBe(200);
    expect((await get("/snapshot?from=2001-01-01&to=2026-01-02")).status).toBe(400);
    expect((await get("/snapshot?from=&to=2026-01-02")).status).toBe(400);
    expect((await get("/snapshot?from=2024-01-01")).status).toBe(400);
  });

  it("answers store failures with a json error", async () => {
    const { store } = await setup();
    const broken = ledgerRoutes(() => ({
      ...store,
      accounts: () => Promise.reject(new Error("db down")),
    }));
    const res = await broken.request("/accounts");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal error" });
  });
});

describe("count as spending and recurring decisions", () => {
  it("patches countAsSpending and returns the transaction", async () => {
    const { send } = await setup();
    const res = await send("PATCH", "/transactions/t1", { countAsSpending: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: "t1", countAsSpending: false });
    expect((await send("PATCH", "/transactions/t1", { countAsSpending: "no" })).status).toBe(400);
  });

  it("lists and saves recurring decisions", async () => {
    const { get, send } = await setup();
    expect(await (await get("/recurring/decisions")).json()).toEqual([]);
    const saved = await send("PUT", "/recurring/decisions/gym%7Cmonthly", { decision: "rejected" });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ streamKey: "gym|monthly", decision: "rejected" });
    expect(await (await get("/recurring/decisions")).json()).toMatchObject([
      { streamKey: "gym|monthly", decision: "rejected" },
    ]);
  });

  it.each([{}, { decision: "maybe" }, { decision: "confirmed", extra: 1 }])(
    "rejects decision body %j",
    async (body) => {
      const { send } = await setup();
      expect((await send("PUT", "/recurring/decisions/k", body)).status).toBe(400);
    },
  );
});

describe("POST /recurring/bills", () => {
  it("makes a charge's merchant a confirmed bill stream at once", async () => {
    const { store, send } = await setup();
    const res = await send("POST", "/recurring/bills", { transactionId: "t1", isBill: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ changeId: expect.any(String) });
    const schedule = await store.scheduleEntries();
    expect(schedule).toMatchObject([
      {
        name: "Corner Market",
        cadence: { every: "month", interval: 1, day: 10 },
        amountCents: -5_000,
        categoryId: "c1",
        anchor: "2026-01-10",
        state: "confirmed",
      },
    ]);
  });

  it("dismisses a category's bills, and brings them back", async () => {
    const { store, send } = await setup();
    await send("POST", "/recurring/bills", { transactionId: "t1", isBill: true });
    const states = async () => (await store.scheduleEntries()).map((e) => e.state);
    const off = await send("POST", "/recurring/bills", { billId: "c1", isBill: false });
    expect(off.status).toBe(200);
    expect(await states()).toEqual(["dismissed"]);
    expect((await send("POST", "/recurring/bills", { billId: "c1", isBill: true })).status).toBe(
      200,
    );
    expect(await states()).toEqual(["confirmed"]);
  });

  it.each([[{}], [{ transactionId: "missing", isBill: true }], [{ billId: "c1", isBill: "no" }]])(
    "refuses %j",
    async (body) => {
      const { send } = await setup();
      expect((await send("POST", "/recurring/bills", body)).status).toBeGreaterThanOrEqual(400);
    },
  );
});

describe("PUT /transactions/:id/split body checks", () => {
  it("refuses a body or lines of the wrong shape", async () => {
    const { store } = await setup();
    const put = (body: string) =>
      ledgerRoutes(() => store).request("/transactions/t1/split", { method: "PUT", body });
    for (const body of ['{"lines":"x"}', '{"lines":{}}', '{"lines":null}', "[]", "null", "{"])
      expect((await put(body)).status).toBe(400);
  });
});

describe("bulk category set on split rows", () => {
  it("skips split rows, reports them, and applies the rest", async () => {
    const { get, send } = await setup();
    await send("PUT", "/transactions/t1/split", {
      lines: [{ categoryId: "c1", amountCents: -1_000 }, { categoryId: "c2" }],
    });
    const only = await send("PATCH", "/transactions", { ids: ["t1"], set: { categoryId: "c2" } });
    expect(only.status).toBe(400);
    expect(await only.json()).toMatchObject({ error: expect.stringContaining("split") });
    const emptyTags = await send("PATCH", "/transactions", {
      ids: ["t1"],
      set: { categoryId: "c2" },
      addTags: [],
      removeTags: [],
    });
    expect(emptyTags.status).toBe(400);
    expect(await emptyTags.json()).not.toHaveProperty("changeId");
    const mixed = await send("PATCH", "/transactions", {
      ids: ["t1", "t2"],
      set: { categoryId: "c2", notes: "n" },
    });
    expect(mixed.status).toBe(200);
    expect(await mixed.json()).toMatchObject({ skipped: [{ id: "t1" }] });
    const rows = (await (
      await get("/transactions?from=2026-01-01&to=2026-03-31")
    ).json()) as Transaction[];
    expect(rows.find((t) => t.id === "t1")).toMatchObject({ notes: "n" });
    expect(rows.find((t) => t.id === "t1")?.splits?.[0]?.categoryId).toBe("c1");
    expect(rows.find((t) => t.id === "t2")).toMatchObject({ categoryId: "c2", notes: "n" });
  });
});
