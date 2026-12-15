import { expect, it } from "vitest";
import { makeAccount } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const statement = {
  account: "manual1",
  start: "2030-01-01",
  end: "2030-01-31",
  opening_cents: 10_000,
  closing_cents: 5_000,
  rows: [
    { date: "2030-01-05", amount_cents: -2_000, description: "Cafe Downtown" },
    { date: "2030-01-20", amount_cents: -3_000, description: "Book Shop" },
  ],
};

const setup = async () => {
  const store = d1Ledger(testD1());
  await store.upsertAccounts([
    makeAccount({ id: "manual1", source: "manual" }),
    makeAccount({ id: "feed1", source: "plaid" }),
  ]);
  const app = ledgerRoutes(() => store);
  const post = async (body: unknown, query = "") => {
    const res = await app.request(`/statements/import${query}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  return { store, post };
};

it("previews with a dry run, imports once and logs a change that can be undone", async () => {
  const { store, post } = await setup();
  const preview = await post(statement, "?dryRun=1");
  expect(preview).toEqual({ status: 200, body: { added: 2, skipped: 0, changeId: null } });
  expect(
    await store.transactions({ from: "2030-01-01", to: "2030-01-31", limit: 10 }),
  ).toHaveLength(0);

  const done = await post(statement);
  expect(done.status).toBe(200);
  expect(done.body).toMatchObject({ added: 2, skipped: 0 });
  const rows = await store.transactions({ from: "2030-01-01", to: "2030-01-31", limit: 10 });
  expect(rows).toHaveLength(2);

  const again = await post(statement);
  expect(again.body).toMatchObject({ added: 0, skipped: 2 });

  const undone = await store.undoChange(done.body.changeId as string, false);
  expect(undone.kind).toBe("done");
  expect(
    await store.transactions({ from: "2030-01-01", to: "2030-01-31", limit: 10 }),
  ).toHaveLength(0);
});

it("refuses a statement that does not tie out and an account with a bank feed", async () => {
  const { post } = await setup();
  const untied = await post({ ...statement, closing_cents: 4_000 });
  expect(untied.status).toBe(400);
  expect(untied.body.error).toBe("opening plus rows does not equal closing");
  const feed = await post({ ...statement, account: "feed1" });
  expect(feed.status).toBe(400);
  expect(feed.body.error).toBe("this account syncs from a bank feed");
  expect((await post({})).status).toBe(400);
});
