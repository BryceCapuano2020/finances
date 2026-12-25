import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";
import { ledgerDailyRoutes } from "./ledger-daily.ts";

const setup = async (extra = 0) => {
  let n = 0;
  const store = d1Ledger(testD1(), undefined, () => `id${++n}`);
  await store.upsertAccounts([
    makeAccount(),
    makeAccount({ id: "shut", externalId: "e2", name: "Old" }),
  ]);
  await store.closeAccounts(["shut"], "2026-02-01");
  await store.upsertCategories([
    makeCategory(),
    makeCategory({ id: "c2", name: "Rent" }),
    makeCategory({ id: "move", name: "Transfer", kind: "transfer" }),
  ]);
  const ids = ["plain", "split", "waiting", "moved", "shutrow"];
  await store.upsertTransactions([
    makeTransaction({ id: "plain" }),
    makeTransaction({ id: "split", amountCents: -2_000 }),
    makeTransaction({ id: "waiting", pending: true }),
    makeTransaction({ id: "moved", categoryId: "move" }),
    makeTransaction({ id: "shutrow", accountId: "shut" }),
    ...Array.from({ length: extra }, (_, i) => makeTransaction({ id: `more${i}` })),
  ]);
  const ledger = ledgerRoutes(() => store);
  const daily = ledgerDailyRoutes(() => store);
  const send = async (app: typeof ledger, method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const patch = (body: unknown) => send(ledger, "PATCH", "/transactions", body);
  await send(ledger, "PUT", "/transactions/split/split", {
    lines: [{ categoryId: "c1", amountCents: -500 }, { categoryId: "c2" }],
  });
  const tag = (await send(daily, "POST", "/tags", { name: "Trip" })).body as { id: string };
  const rows = () => Promise.all(ids.map((id) => store.transactionById(id)));
  return { store, ids, patch, tagId: tag.id, rows };
};

describe("one edit on several rows", () => {
  it("sets a category on every row except the split one, as one change", async () => {
    const { ids, patch, rows } = await setup();
    const res = await patch({ ids, set: { categoryId: "c2" } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ skipped: [{ id: "split" }] });
    const after = await rows();
    expect(after.map((t) => t?.categoryId)).toEqual(["c2", "c1", "c2", "c2", "c2"]);
    expect(after.map((t) => t?.reviewed)).toEqual([false, false, false, false, false]);
  });

  it("tags and reviews every row, the split one too", async () => {
    const { ids, patch, tagId, rows } = await setup();
    expect((await patch({ ids, set: {}, addTags: [tagId] })).status).toBe(200);
    expect((await patch({ ids, set: { reviewed: true } })).status).toBe(200);
    const after = await rows();
    expect(after.map((t) => t?.tagIds)).toEqual(ids.map(() => [tagId]));
    expect(after.map((t) => t?.reviewed)).toEqual(ids.map(() => true));
  });

  it("refuses a tag that no longer exists and writes nothing", async () => {
    const { ids, patch, rows } = await setup();
    const res = await patch({ ids, set: {}, addTags: ["gone"] });
    expect(res).toMatchObject({ status: 400, body: { error: "tagIds must be existing tags" } });
    expect((await rows()).flatMap((t) => t?.tagIds ?? [])).toEqual([]);
  });

  it("takes 500 rows in one change", async () => {
    const { patch } = await setup(495);
    const ids = [
      "plain",
      "split",
      "waiting",
      "moved",
      "shutrow",
      ...Array.from({ length: 495 }, (_, i) => `more${i}`),
    ];
    const res = await patch({ ids, set: { categoryId: "c2" } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ changeId: expect.any(String) });
  });
});
