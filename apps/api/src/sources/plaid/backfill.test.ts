import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, seedItem } from "../../../test/plaid/fake.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { type PlaidApi, PlaidError } from "./client.ts";
import type { PlaidTransaction } from "./map.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { SYNC_ACTOR } from "./writes.ts";

const STAMP = "2030-03-12T12:00:00.000Z";

const page = (over: Record<string, unknown> = {}) => ({
  added: [],
  modified: [],
  removed: [],
  next_cursor: "after",
  has_more: false,
  ...over,
});

const bought = (id: string, posted: string, authorized: string | null, over = {}) =>
  plaidTx(id, { date: posted, authorized_date: authorized, ...over });

const setup = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const ledger = d1Ledger(db, () => STAMP, undefined, SYNC_ACTOR);
  await ledger.upsertAccounts([makeAccount({ id: "plaid:acc_chk", externalId: "acc_chk" })]);
  const fetches: (string | null)[] = [];
  const apiFor = (history: PlaidTransaction[], next: Record<string, unknown> = {}): PlaidApi => {
    const fake = fakePlaid({
      "/transactions/sync": (body: Record<string, unknown>) => {
        fetches.push((body.cursor as string | undefined) ?? null);
        return body.cursor ? page({ next_cursor: "later", ...next }) : page({ added: history });
      },
    });
    return async (path, body) => {
      const res = await fake.fetchFn(`https://sandbox.plaid.com${path}`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new PlaidError(String(json.error_code), "failed", res.status);
      return json as never;
    };
  };
  let n = 0;
  const run = async (api: PlaidApi) =>
    syncItemTransactions(
      {
        api,
        db,
        items,
        runs: syncRuns(db),
        ledger,
        now: () => STAMP,
        newId: () => `run-${++n}`,
      },
      (await items.get("item-1")) as never,
    );
  const dates = async () =>
    Object.fromEntries(
      (
        await db
          .prepare("SELECT id, date FROM transactions ORDER BY id")
          .all<{ id: string; date: string }>()
      ).results.map((r) => [r.id, r.date]),
    );
  const postedOnly = async (rows: PlaidTransaction[]) => {
    await run(apiFor(rows.map((r) => ({ ...r, authorized_date: null }))));
    await db.prepare("UPDATE plaid_items SET dated_by_purchase = 0").run();
    await db.prepare("UPDATE plaid_items SET cursor = 'after'").run();
  };
  return { db, items, ledger, apiFor, run, dates, postedOnly, fetches };
};

it("a pending row that posts later keeps its purchase date, with no duplicate", async () => {
  const { apiFor, run, dates } = await setup();
  await run(apiFor([bought("pend", "2030-03-08", "2030-03-08", { pending: true })], {}));
  await run(
    apiFor([], {
      added: [bought("posted", "2030-03-10", "2030-03-08", { pending_transaction_id: "pend" })],
      removed: [{ transaction_id: "pend" }],
    }),
  );
  expect(await dates()).toEqual({ "plaid:posted": "2030-03-08" });
});

it("re-dates old rows once, as one undoable run, keeping user edits", async () => {
  const history = [
    bought("t1", "2030-03-10", "2030-03-08"),
    bought("t2", "2030-03-09", "2030-03-09"),
    bought("t3", "2030-03-11", null),
  ];
  const { db, items, ledger, apiFor, run, dates, postedOnly, fetches } = await setup();
  await postedOnly(history);
  await ledger.setOverride("plaid:t1", { notes: "split" });
  fetches.length = 0;

  await run(apiFor(history));
  expect(await dates()).toEqual({
    "plaid:t1": "2030-03-08",
    "plaid:t2": "2030-03-09",
    "plaid:t3": "2030-03-11",
  });
  expect(fetches).toEqual(["after", null]);
  expect((await items.get("item-1"))?.datedByPurchase).toBe(true);
  const override = await db
    .prepare("SELECT notes FROM transaction_overrides WHERE transaction_id = 'plaid:t1'")
    .first<{ notes: string }>();
  expect(override?.notes).toBe("split");

  const redate = await syncRuns(db).newest("item-1");
  expect(redate).toMatchObject({ cursorBefore: "later", cursorAfter: "later" });
  const batches = await ledger.changes(null, 10, { sessionId: redate?.id ?? "" });
  expect(batches.batches.map((b) => b.counts)).toEqual([{ added: 0, updated: 2, removed: 0 }]);

  fetches.length = 0;
  await run(apiFor(history));
  expect(fetches).toEqual(["later"]);

  await ledger.undoSession(redate?.id ?? "", { allowSync: true });
  expect((await dates())["plaid:t1"]).toBe("2030-03-10");
});

it("leaves rows the owner removed out of the ledger", async () => {
  const history = [
    bought("t1", "2030-03-10", "2030-03-08"),
    bought("t2", "2030-03-10", "2030-03-07"),
  ];
  const { db, apiFor, run, dates, postedOnly } = await setup();
  await postedOnly(history);
  await db.prepare("DELETE FROM transactions WHERE id = 'plaid:t2'").run();
  await db
    .prepare(
      "INSERT INTO removed_bank_rows (transaction_id, account_id) VALUES ('plaid:t2', 'plaid:acc_chk')",
    )
    .run();
  await run(apiFor(history));
  expect(await dates()).toEqual({ "plaid:t1": "2030-03-08" });
});

it("records no run when every date is already right", async () => {
  const history = [bought("t1", "2030-03-10", "2030-03-10")];
  const { db, items, apiFor, run } = await setup();
  await run(apiFor(history));
  await db.prepare("UPDATE plaid_items SET dated_by_purchase = 0, cursor = 'after'").run();
  const before = await syncRuns(db).newest("item-1");
  await run(apiFor(history));
  expect((await syncRuns(db).newest("item-1"))?.id).toBe(before?.id);
  expect((await items.get("item-1"))?.datedByPurchase).toBe(true);
});
