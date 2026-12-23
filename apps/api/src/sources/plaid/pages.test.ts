import { expect, it } from "vitest";
import { fakePlaid, plaidError } from "../../../test/plaid/fake.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { type PlaidApi, PlaidError } from "./client.ts";
import { fetchChanges, type SyncPage } from "./pages.ts";

const page = (over: Partial<SyncPage> = {}) => ({
  added: [],
  modified: [],
  removed: [],
  next_cursor: "c",
  has_more: false,
  ...over,
});

// What a sync over these pages ends up with.
const mergePages = (pages: SyncPage[]) => {
  let n = 0;
  const api: PlaidApi = async () => {
    const at = n++;
    return { ...pages[at], next_cursor: `m${at}`, has_more: at < pages.length - 1 } as never;
  };
  return fetchChanges(api, "access", null);
};

it("keeps an add that follows a remove of the same id one page later", async () => {
  const merged = await mergePages([
    page({ removed: [{ transaction_id: "t1" }] }),
    page({ added: [plaidTx("t1")] }),
  ]);
  expect(merged.upserts.map((t) => t.transaction_id)).toEqual(["t1"]);
  expect(merged.removed).toEqual([]);
});

it("drops an add that a later page removes", async () => {
  const merged = await mergePages([
    page({ added: [plaidTx("t1"), plaidTx("t2")] }),
    page({ removed: [{ transaction_id: "t1" }] }),
  ]);
  expect(merged.upserts.map((t) => t.transaction_id)).toEqual(["t2"]);
  expect(merged.removed).toEqual(["t1"]);
});

it("keeps the newest version of a modified row", async () => {
  const merged = await mergePages([
    page({ added: [plaidTx("t1", { amount: 5 })] }),
    page({ modified: [plaidTx("t1", { amount: 7 })] }),
  ]);
  expect(merged.upserts).toEqual([plaidTx("t1", { amount: 7 })]);
});

const pagedApi = (pages: Record<string, unknown>[], failFirst = 0) => {
  const fake = fakePlaid({
    "/transactions/sync": (body: Record<string, unknown>) => {
      if (body.cursor === "p1" && failFirst-- > 0)
        return plaidError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION");
      return pages[body.cursor === "p1" ? 1 : 0];
    },
  });
  const api: PlaidApi = async (path, body) => {
    const res = await fake.fetchFn(`https://sandbox.plaid.com${path}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new PlaidError(String(json.error_code), "x", res.status);
    return json as never;
  };
  return { api, fake };
};

it("fetches every page and returns the final cursor", async () => {
  const { api } = pagedApi([
    page({ added: [plaidTx("t1")], next_cursor: "p1", has_more: true }),
    page({ added: [plaidTx("t2")], next_cursor: "p2" }),
  ]);
  const changes = await fetchChanges(api, "access", null);
  expect(changes.upserts.map((t) => t.transaction_id)).toEqual(["t1", "t2"]);
  expect(changes.cursor).toBe("p2");
});

it("restarts from the first cursor on a mutation during pagination", async () => {
  const { api, fake } = pagedApi(
    [
      page({ added: [plaidTx("t1")], next_cursor: "p1", has_more: true }),
      page({ added: [plaidTx("t2")], next_cursor: "p2" }),
    ],
    1,
  );
  const changes = await fetchChanges(api, "access", "start");
  expect(changes.upserts.map((t) => t.transaction_id)).toEqual(["t1", "t2"]);
  const cursors = fake.seen
    .filter((s) => s.path === "/transactions/sync")
    .map((s) => s.body.cursor);
  expect(cursors).toEqual(["start", "p1", "start", "p1"]);
});

it("gives up after repeated mutations", async () => {
  const { api } = pagedApi(
    [page({ next_cursor: "p1", has_more: true }), page({ next_cursor: "p2" })],
    9,
  );
  await expect(fetchChanges(api, "access", null)).rejects.toThrow(PlaidError);
});

it("stops with a clear error when the cursor does not advance", async () => {
  let calls = 0;
  const api: PlaidApi = async () => {
    calls++;
    return page({ next_cursor: "p1", has_more: true }) as never;
  };
  await expect(fetchChanges(api, "access", "p1")).rejects.toMatchObject({
    code: "SYNC_CURSOR_STUCK",
  });
  expect(calls).toBe(1);
});

it("stops with a clear error past the page cap", async () => {
  let n = 0;
  const api: PlaidApi = async () => page({ next_cursor: `c${n++}`, has_more: true }) as never;
  await expect(fetchChanges(api, "access", null)).rejects.toMatchObject({
    code: "SYNC_TOO_MANY_PAGES",
  });
  expect(n).toBe(200);
});
