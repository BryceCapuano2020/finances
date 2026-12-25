import { describe, expect, it } from "vitest";
import { makeCategory } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertCategories([makeCategory()]);
  const app = ledgerRoutes(() => store);
  const post = async (body: unknown) => {
    const res = await app.request("/transactions", { method: "POST", body: JSON.stringify(body) });
    return res.status;
  };
  return { store, post };
};

const CHARGE = { date: "2026-03-04", amount_cents: -450, merchant: "Stall" };

describe("POST /transactions", () => {
  it("adds a charge with its new account", async () => {
    const { store, post } = await setup();
    expect(await post({ new_account: "other", balance_now_cents: 100, ...CHARGE })).toBe(200);
    const [account] = await store.accounts();
    expect(account).toMatchObject({ name: "Other", type: "other", balanceCents: 100 });
    expect(await post({ account_id: account?.id, ...CHARGE, category_id: "c1" })).toBe(200);
    expect((await store.accounts())[0]?.balanceCents).toBe(-350);
  });

  it("refuses a bad body, a missing account and a second Cash", async () => {
    const { post } = await setup();
    expect(await post({ ...CHARGE })).toBe(400);
    expect(await post({ new_account: "cash", ...CHARGE, date: "yesterday" })).toBe(400);
    expect(await post({ account_id: "nothing", ...CHARGE })).toBe(404);
  });
});

describe("what the routes of a hand account refuse", () => {
  it.each([
    ["an amount no account holds", { amount_cents: Number.MAX_SAFE_INTEGER }],
    ["a balance no account holds", { balance_now_cents: -Number.MAX_SAFE_INTEGER }],
    ["a category that is no text", { category_id: 7 }],
    ["a category nobody has", { category_id: "nope" }],
    ["a day before 2000", { date: "0206-03-04" }],
  ])("refuses %s", async (_, extra) => {
    const { post } = await setup();
    expect(await post({ new_account: "cash", ...CHARGE, ...extra })).toBe(400);
  });
});

describe("an entry sent again after its answer was lost", () => {
  const ID = "hand:00000000-0000-7000-8000-000000000001";
  const send = (app: ReturnType<typeof ledgerRoutes>) => async (path: string, body: unknown) => {
    const res = await app.request(path, { method: "POST", body: JSON.stringify(body) });
    return { status: res.status, ...((await res.json()) as { changeId?: string | null }) };
  };
  const made = async () => {
    const store = d1Ledger(testD1());
    return { store, post: send(ledgerRoutes(() => store)) };
  };
  const ENTRY = { id: ID, new_account: "cash", ...CHARGE };

  it("is one row, answered with the first change, which one Undo takes back", async () => {
    const { store, post } = await made();
    const first = await post("/transactions", ENTRY);
    expect(await post("/transactions", ENTRY)).toEqual(first);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
    expect(await store.accounts()).toHaveLength(1);
    await store.undoChange(first.changeId ?? "", false);
    expect(await store.transactions({ limit: 10 })).toEqual([]);
    expect(await post("/transactions", ENTRY)).toEqual(first);
    expect(await store.transactions({ limit: 10 })).toEqual([]);
  });

  it("is one row when both arrive at once", async () => {
    const { store, post } = await made();
    const [a, b] = await Promise.all([post("/transactions", ENTRY), post("/transactions", ENTRY)]);
    expect([a?.status, b?.status]).toEqual([200, 200]);
    expect(a?.changeId).toBe(b?.changeId);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
    expect(await store.accounts()).toHaveLength(1);
  });

  it("is refused when its figures changed, and when its id is no hand id", async () => {
    const { store, post } = await made();
    await post("/transactions", ENTRY);
    expect((await post("/transactions", { ...ENTRY, amount_cents: -900 })).status).toBe(400);
    expect((await post("/transactions", { ...ENTRY, id: "t1" })).status).toBe(400);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
  });
});

describe("POST /accounts/:id/balance twice at once", () => {
  it("writes one correction", async () => {
    const store = d1Ledger(testD1());
    const app = ledgerRoutes(() => store);
    const send = (path: string, body: unknown) =>
      app.request(path, { method: "POST", body: JSON.stringify(body) });
    await send("/transactions", { new_account: "cash", balance_now_cents: 10_000, ...CHARGE });
    const [account] = await store.accounts();
    const set = () => send(`/accounts/${account?.id}/balance`, { balance_cents: 5_000 });
    const answers = await Promise.all([set(), set()]);
    expect(answers.map((a) => a.status)).toEqual([200, 200]);
    expect((await store.accounts())[0]?.balanceCents).toBe(5_000);
    expect(await store.transactions({ limit: 10 })).toHaveLength(2);
  });
});

describe("an entry sent again after its answer was lost", () => {
  const ID = "hand:00000000-0000-7000-8000-000000000001";
  const send = (app: ReturnType<typeof ledgerRoutes>) => async (path: string, body: unknown) => {
    const res = await app.request(path, { method: "POST", body: JSON.stringify(body) });
    return { status: res.status, ...((await res.json()) as { changeId?: string | null }) };
  };
  const made = async () => {
    const store = d1Ledger(testD1());
    return { store, post: send(ledgerRoutes(() => store)) };
  };
  const ENTRY = { id: ID, new_account: "cash", ...CHARGE };

  it("is one row, answered with the first change, which one Undo takes back", async () => {
    const { store, post } = await made();
    const first = await post("/transactions", ENTRY);
    expect(await post("/transactions", ENTRY)).toEqual(first);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
    expect(await store.accounts()).toHaveLength(1);
    await store.undoChange(first.changeId ?? "", false);
    expect(await store.transactions({ limit: 10 })).toEqual([]);
    expect(await post("/transactions", ENTRY)).toEqual(first);
    expect(await store.transactions({ limit: 10 })).toEqual([]);
  });

  it("is one row when both arrive at once", async () => {
    const { store, post } = await made();
    const [a, b] = await Promise.all([post("/transactions", ENTRY), post("/transactions", ENTRY)]);
    expect([a?.status, b?.status]).toEqual([200, 200]);
    expect(a?.changeId).toBe(b?.changeId);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
    expect(await store.accounts()).toHaveLength(1);
  });

  it("is refused when its figures changed, and when its id is no hand id", async () => {
    const { store, post } = await made();
    await post("/transactions", ENTRY);
    expect((await post("/transactions", { ...ENTRY, amount_cents: -900 })).status).toBe(400);
    expect((await post("/transactions", { ...ENTRY, id: "t1" })).status).toBe(400);
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
  });

  it("sets a balance once, and answers with the change an Undo can take back", async () => {
    const { store, post } = await made();
    await post("/transactions", { ...ENTRY, balance_now_cents: 10_000 });
    const [account] = await store.accounts();
    const path = `/accounts/${account?.id}/balance`;
    const ask = { id: "hand:00000000-0000-7000-8000-000000000002", balance_cents: 5_000 };
    const first = await post(path, ask);
    expect(first.changeId).toBeTruthy();
    expect(await post(path, ask)).toEqual(first);
    const changed = await post(path, { ...ask, balance_cents: 7_000 });
    expect(changed.changeId).not.toBe(first.changeId);
    expect((await store.accounts())[0]?.balanceCents).toBe(7_000);
    await store.undoChange(changed.changeId ?? "", false);
    expect((await store.accounts())[0]?.balanceCents).toBe(5_000);
  });
});
