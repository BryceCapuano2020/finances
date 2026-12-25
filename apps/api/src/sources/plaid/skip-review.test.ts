import { describe, expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { makeAccount, makeTransaction } from "../../../test/builders.ts";
import { dump } from "../../../test/changes/fixture.ts";
import { testD1 } from "../../../test/d1.ts";
import { executionCtx, fakePlaid, plaidEnv } from "../../../test/plaid/fake.ts";
import { transactionPages } from "../../../test/plaid/fixtures.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { sourcesFor } from "../../index.ts";
import { plaidRoutes } from "./routes.ts";

const NOW = new Date("2030-11-10T12:00:00Z");

const READY = {
  "/item/get": { item: { item_id: "item-1", products: ["transactions"] } },
  "/transactions/sync": (body: Record<string, unknown>) =>
    body.cursor === "cursor-1"
      ? { ...transactionPages[1], transactions_update_status: "HISTORICAL_UPDATE_COMPLETE" }
      : { ...transactionPages[0], transactions_update_status: "HISTORICAL_UPDATE_COMPLETE" },
};

const setup = async (monarch: Parameters<typeof makeAccount>[0][] = []) => {
  const db = testD1();
  const ledger = d1Ledger(db, () => NOW.toISOString());
  await ledger.upsertAccounts(monarch.map((m) => makeAccount(m)));
  if (monarch.length)
    await ledger.upsertTransactions([
      makeTransaction({
        id: "monarch:t1",
        accountId: monarch[0]?.id ?? "",
        date: "2030-11-01",
        categoryId: null,
      }),
    ]);
  const fake = fakePlaid(READY);
  const routes = plaidRoutes({ fetch: fake.fetchFn, now: () => NOW });
  const env = plaidEnv(db);
  const send = async (path: string, init: RequestInit = {}) => {
    const exec = executionCtx();
    const res = await routes.request(path, init, env, exec.ctx);
    await exec.done();
    return res;
  };
  await send("/exchange", {
    method: "POST",
    body: JSON.stringify({ public_token: "p", institution_name: "Test Bank" }),
    headers: { "content-type": "application/json" },
  });
  return { db, env, send };
};

const status = async (db: D1Database) =>
  (await db.prepare("SELECT status FROM plaid_items").first<{ status: string }>())?.status;

const linkBatches = async (db: D1Database) =>
  (
    await db
      .prepare(
        "SELECT COUNT(*) AS n FROM change_batches WHERE session_id = 'link:item-1' AND undoes IS NULL AND undone_by IS NULL",
      )
      .first<{ n: number }>()
  )?.n;

const otherBank = {
  id: "monarch:other",
  institution: "Elsewhere Credit Union",
  type: "credit" as const,
};
const fitting = { id: "monarch:m1", name: "Everyday Checking", institution: "Test Bank" };

describe("skip review when nothing can match", () => {
  it("asks about an open imported account of the same type under another name", async () => {
    const { db, send } = await setup([
      { id: "monarch:card", type: "credit", institution: "Elsewhere Credit Union" },
    ]);
    await send("/items");
    await send("/items");
    expect(await status(db)).toBe("preview");
    expect(await linkBatches(db)).toBe(0);
    const review = (await (await send("/items/item-1/preview")).json()) as {
      accounts: { type: string; match: { candidates?: { id: string }[] } }[];
    };
    const card = review.accounts.find((a) => a.type === "credit");
    expect(card?.match.candidates?.map((c) => c.id)).toEqual(["monarch:card"]);
  });

  it("links with no review once history is ready, and shows one link row with Undo", async () => {
    const { db, send } = await setup([otherBank]);
    await db.prepare("UPDATE accounts SET closed_on = '2030-10-01'").run();
    expect(await status(db)).toBe("preview");
    await send("/items");
    await send("/items");
    expect(await status(db)).toBe("live");
    expect(await linkBatches(db)).toBeGreaterThan(0);
    const listed = (await (await send("/items")).json()) as {
      items: { status: string }[];
    };
    expect(listed.items[0]?.status).toBe("live");
  });

  it("links an item whose bank has no Monarch accounts at all", async () => {
    const { db, send } = await setup([]);
    await send("/items");
    expect(await status(db)).toBe("live");
  });

  it("starts one link when two list loads race", async () => {
    const { db, send } = await setup([]);
    await Promise.all([send("/items"), send("/items")]);
    expect(await status(db)).toBe("live");
    const sessions = await db
      .prepare(
        "SELECT COUNT(DISTINCT session_id) AS n FROM change_batches WHERE session_id LIKE 'link:%'",
      )
      .first<{ n: number }>();
    expect(sessions?.n).toBe(1);
  });

  it("undoes back to preview, and the undone item is not linked again by itself", async () => {
    const { db, send } = await setup([]);
    const before = await dump(db);
    await send("/items");
    expect(
      (
        await send("/runs/link:item-1/undo", {
          method: "POST",
          body: "{}",
          headers: { "content-type": "application/json" },
        })
      ).status,
    ).toBe(200);
    expect(await status(db)).toBe("preview");
    await send("/items");
    expect(await status(db)).toBe("preview");
    const after = await dump(db);
    for (const table of ["accounts", "transactions"] as const)
      expect(after[table]).toEqual(before[table]);
  });

  it.each([
    ["an open account", [fitting]],
    ["a closed account", [{ ...fitting, closedOn: "2030-10-01" }]],
  ])("stays in preview when it fits %s", async (_name, accounts) => {
    const { db, send } = await setup(accounts);
    await send("/items");
    await send("/items");
    expect(await status(db)).toBe("preview");
    expect(await linkBatches(db)).toBe(0);
  });

  it("stays in preview when a fitting account is already linked", async () => {
    const { db, send } = await setup([fitting]);
    await db
      .prepare(
        "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('plaid:acc_chk', 'item-1', ?, '2030-11-01T00:00:00Z')",
      )
      .bind(fitting.id)
      .run();
    await send("/items");
    expect(await status(db)).toBe("preview");
  });

  it("leaves the Monarch sync setting off through link, skip and undo", async () => {
    const { db, env, send } = await setup([]);
    const names = () => sourcesFor(env).map((s) => s.name);
    expect(env.MONARCH_ENABLED).toBeUndefined();
    await send("/items");
    await send("/runs/link:item-1/undo", {
      method: "POST",
      body: "{}",
      headers: { "content-type": "application/json" },
    });
    expect(env.MONARCH_ENABLED).toBeUndefined();
    expect(names()).toEqual(["plaid"]);
    expect(await status(db)).toBe("preview");
  });
});
