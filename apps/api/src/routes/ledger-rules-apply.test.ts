import { expect, it, onTestFinished, vi } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Dining" })]);
  await store.upsertTransactions([
    makeTransaction({ id: "t1", merchant: "Corner Cafe", categoryId: null, date: "2030-01-10" }),
    makeTransaction({ id: "t2", merchant: "Other Shop", categoryId: null, date: "2030-01-11" }),
    makeTransaction({ id: "t3", merchant: "Corner Cafe", categoryId: "c1", date: "2030-01-12" }),
  ]);
  await store.setOverride("t3", { categoryId: "c1" });
  const app = ledgerRoutes(() => store);
  // `raw` is sent as is, for bodies that JSON.stringify cannot make.
  const send = async (method: string, path: string, body?: unknown, raw?: string) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: raw ?? (body === undefined ? null : JSON.stringify(body)),
    });
    return {
      status: res.status,
      body: (await res.json().catch(() => null)) as {
        before: { id: string; categoryId: string | null }[];
        after: { id: string }[];
      },
    };
  };
  const rows = () => store.transactions({ from: "2030-01-01", to: "2030-12-31", limit: 50 });
  return { store, send, rows };
};

it("applies the saved rules to existing transactions and can restore them", async () => {
  const { store, send, rows } = await setup();
  await store.createRule({
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "c2" },
  });
  const applied = await send("POST", "/rules/apply", { today: "2030-06-01" });
  expect(applied.status).toBe(200);
  expect(applied.body.after.map((t) => t.id)).toEqual(["t1"]);
  expect(applied.body.before[0]?.categoryId).toBeNull();
  expect((await rows()).find((t) => t.id === "t1")?.categoryId).toBe("c2");
  expect((await rows()).find((t) => t.id === "t3")?.categoryId).toBe("c1");

  const restored = await send("POST", "/rules/restore", { rows: applied.body.before });
  expect(restored.status).toBe(200);
  expect((await rows()).find((t) => t.id === "t1")?.categoryId).toBeNull();
});

it("rejects a restore body that is not a list of states", async () => {
  const { send } = await setup();
  expect((await send("POST", "/rules/restore", { rows: [{ id: 5 }] })).status).toBe(400);
});

it("keeps the error short for a long id in a restore", async () => {
  const { send } = await setup();
  const rows = [{ id: "x".repeat(5000), merchant: "m", categoryId: null }];
  const res = await send("POST", "/rules/restore", { rows });
  expect(res.status).toBe(400);
  expect(JSON.stringify(res.body).length).toBeLessThan(300);
});

it("applies only the saved rule and keeps a manual category", async () => {
  const { store, send, rows } = await setup();
  const cafe = await store.createRule({
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "c2" },
  });
  await store.createRule({
    criteria: { merchant: { op: "eq", value: "Other Shop" } },
    actions: { setCategoryId: "c2" },
  });
  const applied = await send("POST", "/rules/apply", { today: "2030-06-01", ruleId: cafe.id });
  expect(applied.body.after.map((t) => t.id)).toEqual(["t1"]);
  expect((await rows()).find((t) => t.id === "t2")?.categoryId).toBeNull();
  expect((await rows()).find((t) => t.id === "t3")?.categoryId).toBe("c1");
});

it("rejects an unknown rule id", async () => {
  const { send } = await setup();
  expect((await send("POST", "/rules/apply", { ruleId: "nope" })).status).toBe(404);
});

// Without a `today` in the body the route uses the clock, and the rows are dated 2030.
const pinClock = () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-06-01T12:00:00Z") });
  onTestFinished(() => {
    vi.useRealTimers();
  });
};

it.each([
  ["a number ruleId", '{"ruleId":5}'],
  ["a null ruleId", '{"ruleId":null}'],
  ["a list ruleId", '{"ruleId":["r1"]}'],
  ["malformed JSON", "{not json"],
  ["a body that is not an object", '"r1"'],
  ["a blank body", "  "],
])("refuses to apply with %s and writes nothing", async (_, raw) => {
  pinClock();
  const { store, send, rows } = await setup();
  await store.createRule({
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "c2" },
  });
  const before = await rows();
  expect((await send("POST", "/rules/apply", undefined, raw)).status).toBe(400);
  expect(await rows()).toEqual(before);
});

it.each([
  ["no body", undefined],
  ["an empty object", {}],
])("applies every rule with %s", async (_, body) => {
  pinClock();
  const { store, send, rows } = await setup();
  await store.createRule({
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "c2" },
  });
  expect((await send("POST", "/rules/apply", body)).status).toBe(200);
  expect((await rows()).find((t) => t.id === "t1")?.categoryId).toBe("c2");
});

it("refuses a restore that would name a category merged away since", async () => {
  const { store, send, rows } = await setup();
  await store.createRule({
    criteria: { merchant: { op: "eq", value: "Corner Cafe" } },
    actions: { setCategoryId: "c2" },
  });
  const applied = await send("POST", "/rules/apply", { today: "2030-06-01" });
  await store.mergeCategory("c2", "c1");
  const before = await rows();
  const restored = await send("POST", "/rules/restore", {
    rows: applied.body.after.map((t) => ({ ...t, categoryId: "c2" })),
  });
  expect(restored).toMatchObject({
    status: 409,
    body: { error: "This cannot be undone on its own" },
  });
  expect(await rows()).toEqual(before);
});

const state = { id: "t1", merchant: "Corner Cafe", categoryId: "c1" };

it.each([
  ["a 100000 character merchant", [{ ...state, merchant: "M".repeat(100_000) }]],
  ["a tag id that does not exist", [{ ...state, tagIds: ["nope"] }]],
  ["5000 copies of one row", Array.from({ length: 5000 }, () => state)],
])("refuses a restore with %s and writes nothing", async (_, rows) => {
  const { send, rows: stored } = await setup();
  const before = await stored();
  expect((await send("POST", "/rules/restore", { rows })).status).toBe(400);
  expect(await stored()).toEqual(before);
});

it("restores a long bank merchant and a tag that exists", async () => {
  const { store, send } = await setup();
  const tag = await store.createTag("Trip");
  const rows = [{ ...state, merchant: "M".repeat(500), tagIds: [tag.id] }];
  expect((await send("POST", "/rules/restore", { rows })).status).toBe(200);
});
