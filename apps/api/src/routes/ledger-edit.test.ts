import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeRule } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  let n = 0;
  const db = testD1();
  const store = d1Ledger(db, undefined, () => `id${++n}`);
  await store.upsertCategories([makeCategory()]);
  const app = ledgerRoutes(() => store);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { db, store, send };
};

describe("budget", () => {
  it("puts and deletes a line", async () => {
    const { send } = await setup();
    const put = await send("PUT", "/budget/2026-01/c1", { plannedCents: 40_000 });
    expect(put).toEqual({
      status: 200,
      body: { month: "2026-01", categoryId: "c1", plannedCents: 40_000, rolloverCents: 0 },
    });
    expect((await send("DELETE", "/budget/2026-01/c1")).status).toBe(200);
    expect((await send("DELETE", "/budget/2026-01/c1")).status).toBe(404);
  });

  it("saves a suggested plan as one change that keeps started months as shown", async () => {
    const { db, store, send } = await setup();
    await store.upsertCategories([makeCategory({ id: "c2", name: "Supermarket" })]);
    await send("PUT", "/budget/2025-10/c1", { plannedCents: 40_000 });
    const lines = () =>
      db
        .prepare("SELECT month, category_id, planned_cents FROM budget_lines ORDER BY 1, 2")
        .all()
        .then((r) => r.results);
    const before = await lines();
    const count = async () => (await store.changes(null, 50)).batches.length;
    const batches = await count();
    const res = await send("PUT", "/budget/2025-10", {
      lines: [
        { categoryId: "c1", plannedCents: 100 },
        { categoryId: "c2", plannedCents: 200 },
      ],
    });
    expect(res.status).toBe(200);
    const [first, second, ...followers] = await lines();
    expect([first, second]).toEqual([
      { month: "2025-10", category_id: "c1", planned_cents: 100 },
      { month: "2025-10", category_id: "c2", planned_cents: 200 },
    ]);
    expect(followers[0]).toEqual({ month: "2025-11", category_id: "c1", planned_cents: 40_000 });
    expect(new Set(followers.map((l) => l.planned_cents))).toEqual(new Set([40_000]));
    expect((await count()) - batches).toBe(1);
    const [made] = (await store.changes(null, 1)).batches;
    await store.undoChange(made?.id ?? "", false);
    expect(await lines()).toEqual([...before, ...followers]);
  });

  it.each([{}, { lines: [] }, { lines: [{ categoryId: "c1" }] }, { lines: [{ plannedCents: 1 }] }])(
    "rejects the lines %j",
    async (body) => {
      const { send } = await setup();
      expect((await send("PUT", "/budget/2026-01", body)).status).toBe(400);
    },
  );

  it("returns 404 for an unknown category", async () => {
    const { send } = await setup();
    expect((await send("PUT", "/budget/2026-01/nope", { plannedCents: 1 })).status).toBe(404);
  });

  it.each([
    ["/budget/2026-13/c1", { plannedCents: 1 }],
    ["/budget/2026-1/c1", { plannedCents: 1 }],
    ["/budget/2026-01/c1", { plannedCents: 1.5 }],
    ["/budget/2026-01/c1", { plannedCents: -1 }],
    ["/budget/2026-01/c1", { plannedCents: "5" }],
    ["/budget/2026-01/c1", {}],
  ])("rejects %s %j with 400", async (path, body) => {
    const { send } = await setup();
    expect((await send("PUT", path, body)).status).toBe(400);
  });
});

describe("categories", () => {
  it("creates with defaults and patches", async () => {
    const { send } = await setup();
    const created = await send("POST", "/categories", {
      name: "Pets",
      group: "Home",
      kind: "expense",
    });
    expect(created).toEqual({
      status: 201,
      body: {
        id: "manual:id1",
        name: "Pets",
        group: "Home",
        kind: "expense",
        variability: "flexible",
        rollover: false,
        emoji: "",
        disabled: false,
      },
    });
    const patched = await send("PATCH", "/categories/manual:id1", {
      disabled: true,
      variability: "fixed",
    });
    expect(patched.body).toMatchObject({ id: "manual:id1", disabled: true, variability: "fixed" });
  });

  it("returns 404 for an unknown id", async () => {
    const { send } = await setup();
    expect((await send("PATCH", "/categories/nope", { name: "x" })).status).toBe(404);
  });

  it.each([
    ["POST", "/categories", { name: "x" }],
    ["POST", "/categories", { name: "x", group: "g", kind: "bogus" }],
    ["POST", "/categories", { name: "x", group: "g", kind: "income", extra: 1 }],
    ["PATCH", "/categories/c1", {}],
    ["PATCH", "/categories/c1", { rollover: "yes" }],
    ["PATCH", "/categories/c1", { variability: "sometimes" }],
    ["PATCH", "/categories/c1", { id: "other" }],
  ])("rejects %s %s %j with 400", async (method, path, body) => {
    const { send } = await setup();
    expect((await send(method, path, body)).status).toBe(400);
  });
});

describe("goals", () => {
  it("has no goal routes", async () => {
    const { send } = await setup();
    expect((await send("POST", "/goals", { name: "Trip", targetCents: 1 })).status).toBe(404);
    expect((await send("PATCH", "/goals/g1", { name: "Trip" })).status).toBe(404);
    expect((await send("DELETE", "/goals/g1")).status).toBe(404);
  });
});

describe("rules", () => {
  const { id: _id, ...rule } = makeRule();

  it("creates, lists, patches and deletes", async () => {
    const { send } = await setup();
    expect(await send("POST", "/rules", rule)).toEqual({
      status: 201,
      body: { ...rule, id: "manual:id1" },
    });
    expect((await send("GET", "/rules")).body).toEqual([{ ...rule, id: "manual:id1" }]);
    const patched = await send("PATCH", "/rules/manual:id1", { actions: { setMerchant: "X" } });
    expect(patched.body).toEqual({ ...rule, id: "manual:id1", actions: { setMerchant: "X" } });
    expect((await send("DELETE", "/rules/manual:id1")).status).toBe(200);
    expect((await send("DELETE", "/rules/manual:id1")).status).toBe(404);
    expect(
      (await send("PATCH", "/rules/nope", { criteria: { statementContains: "x" } })).status,
    ).toBe(404);
  });

  it("stores amount range, account, payback and hide", async () => {
    const { send } = await setup();
    const body = {
      criteria: {
        merchant: { op: "eq", value: "Alex Sample" },
        amount: { op: "between", cents: 1000, toCents: 5000 },
        accountIds: ["a1"],
      },
      actions: { paybackCategoryId: "c1", hide: true, setMerchant: "Alex", addTags: ["trip"] },
    };
    expect(await send("POST", "/rules", body)).toEqual({
      status: 201,
      body: { ...body, id: "manual:id1" },
    });
    const patched = await send("PATCH", "/rules/manual:id1", { actions: { hide: false } });
    expect((patched.body as { actions: unknown }).actions).toEqual({ hide: false });
  });

  it("rejects an unknown payback category and a non-boolean hide", async () => {
    const { send } = await setup();
    const base = { criteria: rule.criteria };
    const unknown = { ...base, actions: { paybackCategoryId: "nope" } };
    expect((await send("POST", "/rules", unknown)).status).toBe(400);
    expect((await send("POST", "/rules", { ...base, actions: { hide: "yes" } })).status).toBe(400);
    await send("POST", "/rules", rule);
    const patch = { actions: { paybackCategoryId: "nope" } };
    expect((await send("PATCH", "/rules/manual:id1", patch)).status).toBe(400);
  });

  it("reorders", async () => {
    const { send } = await setup();
    await send("POST", "/rules", rule);
    await send("POST", "/rules", rule);
    const res = await send("PUT", "/rules/order", { ids: ["manual:id2", "manual:id1"] });
    expect(res.status).toBe(200);
    expect((res.body as { id: string }[]).map((r) => r.id)).toEqual(["manual:id2", "manual:id1"]);
    expect((await send("PUT", "/rules/order", { ids: ["manual:id1"] })).status).toBe(400);
    expect((await send("PUT", "/rules/order", { ids: "x" })).status).toBe(400);
  });

  it("rejects an unknown category, empty criteria and oversized fields", async () => {
    const { send } = await setup();
    const unknown = { ...rule, actions: { setCategoryId: "nope" } };
    expect((await send("POST", "/rules", unknown)).status).toBe(400);
    expect((await send("POST", "/rules", { ...rule, criteria: {} })).status).toBe(400);
    const blank = { merchant: { op: "contains", value: "" } };
    expect((await send("POST", "/rules", { ...rule, criteria: blank })).status).toBe(400);
    const statement = { ...rule, criteria: { statementContains: " " } };
    expect((await send("POST", "/rules", statement)).status).toBe(400);
    await send("POST", "/rules", rule);
    expect((await send("PATCH", "/rules/manual:id1", { criteria: {} })).status).toBe(400);
    expect((await send("PATCH", "/rules/manual:id1", { criteria: blank })).status).toBe(400);
    expect(
      (await send("PATCH", "/rules/manual:id1", { actions: { setCategoryId: "nope" } })).status,
    ).toBe(400);
    const tags = { actions: { addTags: Array.from({ length: 51 }, () => "t") } };
    expect((await send("PATCH", "/rules/manual:id1", tags)).status).toBe(400);
    const longName = { name: "x".repeat(201), group: "g", kind: "expense" };
    expect((await send("POST", "/categories", longName)).status).toBe(400);
  });

  it.each(["__proto__", "constructor"])("rejects a %s key", async (key) => {
    const { send } = await setup();
    const body = `{"name":"x","group":"g","kind":"expense","${key}":{}}`;
    const res = await ledgerRoutes(() => d1Ledger(testD1())).request("/categories", {
      method: "POST",
      body,
    });
    expect(res.status).toBe(400);
    expect(
      (await send("POST", "/categories", { name: "x", group: "g", kind: "expense" })).status,
    ).toBe(201);
  });

  it.each([
    ["POST", "/rules", { actions: {} }],
    ["POST", "/rules", { criteria: {}, actions: { addTags: [1] } }],
    ["POST", "/rules", { criteria: { merchant: { op: "like", value: "x" } }, actions: {} }],
    ["POST", "/rules", { criteria: { unknown: 1 }, actions: {} }],
    ["POST", "/rules", { criteria: { amount: { op: "gt" } }, actions: {} }],
    ["PATCH", "/rules/x", {}],
  ])("rejects %s %s %j with 400", async (method, path, body) => {
    const { send } = await setup();
    expect((await send(method, path, body)).status).toBe(400);
  });
});

describe("accounts", () => {
  it("renames and hides an account", async () => {
    const { store, send } = await setup();
    await store.upsertAccounts([makeAccount()]);
    const res = await send("PATCH", "/accounts/a1", { userName: "Joint", hidden: true });
    expect(res).toMatchObject({ status: 200, body: { userName: "Joint", hidden: true } });
  });

  it.each([
    [{}],
    [{ hidden: "yes" }],
    [{ userName: 5 }],
    [{ userName: "x".repeat(200) }],
    [{ balanceCents: 1 }],
  ])("rejects %j with 400", async (body) => {
    const { store, send } = await setup();
    await store.upsertAccounts([makeAccount()]);
    expect((await send("PATCH", "/accounts/a1", body)).status).toBe(400);
  });

  it("returns 404 for an unknown account", async () => {
    const { send } = await setup();
    expect((await send("PATCH", "/accounts/nope", { hidden: true })).status).toBe(404);
  });
});

describe("keep by statement", () => {
  const feeds = async () => {
    const ctx = await setup();
    await ctx.store.upsertAccounts([
      makeAccount({ id: "m1", externalId: "m1" }),
      makeAccount({ id: "m2", externalId: "m2" }),
      makeAccount({ id: "live", source: "plaid", externalId: "live" }),
      makeAccount({ id: "gone", source: "plaid", externalId: "gone" }),
      makeAccount({ id: "revoked", source: "plaid", externalId: "revoked" }),
    ]);
    const { db } = ctx;
    await db.batch([
      db.prepare(
        `INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at, error)
         VALUES ('i-live', 'Sample Bank', 'x', 't', 't', NULL), ('i-rev', 'Sample Bank', 'x', 't', 't', 'USER_PERMISSION_REVOKED')`,
      ),
      db.prepare(
        "INSERT INTO plaid_item_accounts (account_id, item_id) VALUES ('live', 'i-live'), ('revoked', 'i-rev')",
      ),
      db.prepare(
        "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('live', 'i-live', 'm2', 't')",
      ),
    ]);
    return ctx;
  };

  it.each(["m1", "gone", "revoked"])("switches %s to manual and undoes it", async (id) => {
    const { store, send } = await feeds();
    const res = await send("PATCH", `/accounts/${id}`, { source: "manual" });
    expect(res).toMatchObject({ status: 200, body: { id, source: "manual" } });
    const [batch] = (await store.changes(null, 1)).batches;
    expect(batch?.rows).toMatchObject([{ entityId: id, field: "source", after: "manual" }]);
    await store.undoChange(batch?.id ?? "", false);
    expect((await store.accounts()).find((a) => a.id === id)?.source).not.toBe("manual");
  });

  it.each(["live", "m2"])("refuses %s while a bank feed is live", async (id) => {
    const { send } = await feeds();
    expect((await send("PATCH", `/accounts/${id}`, { source: "manual" })).status).toBe(409);
  });

  it("rejects other sources and unknown accounts", async () => {
    const { send } = await feeds();
    expect((await send("PATCH", "/accounts/m1", { source: "plaid" })).status).toBe(400);
    expect((await send("PATCH", "/accounts/nope", { source: "manual" })).status).toBe(404);
  });
});

describe("category merge route", () => {
  it("merges one category into another and rejects bad requests", async () => {
    const { store, send } = await setup();
    await store.upsertCategories([makeCategory({ id: "c2", name: "Supermarket" })]);
    expect((await send("POST", "/categories/c2/merge", {})).status).toBe(400);
    expect((await send("POST", "/categories/c2/merge", { intoId: "c2" })).status).toBe(400);
    expect((await send("POST", "/categories/nope/merge", { intoId: "c1" })).status).toBe(404);
    expect(await send("POST", "/categories/c2/merge", { intoId: "c1" })).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect((await send("POST", "/categories/c2/merge", { intoId: "c1" })).status).toBe(404);
  });

  it("rejects a merge across category types", async () => {
    const { store, send } = await setup();
    await store.upsertCategories([
      makeCategory({ id: "inc", name: "Paychecks", kind: "income" }),
      makeCategory({ id: "exp", name: "Supermarket", kind: "expense" }),
    ]);
    expect((await send("POST", "/categories/exp/merge", { intoId: "inc" })).status).toBe(400);
    expect((await send("POST", "/categories/inc/merge", { intoId: "exp" })).status).toBe(400);
  });
});

describe("PATCH /transactions with a wrong-shaped body", () => {
  it.each([{ ids: "x" }, { ids: 5 }, { ids: ["a"], set: 5 }, { updates: 5 }, { updates: [null] }])(
    "%j is a 400",
    async (input) => {
      const { send } = await setup();
      const res = await send("PATCH", "/transactions", input);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: expect.any(String) });
    },
  );
});
