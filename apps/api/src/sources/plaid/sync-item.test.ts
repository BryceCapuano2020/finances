import { splitTransaction } from "@finances/core";
import { expect, it } from "vitest";
import { makeAccount } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { fakePlaid, plaidError, seedItem } from "../../../test/plaid/fake.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { d1Ledger } from "../../db/ledger.ts";
import { type PlaidApi, PlaidError } from "./client.ts";
import type { PlaidItem } from "./items.ts";
import { syncRuns } from "./runs.ts";
import { syncItemTransactions } from "./sync-item.ts";
import { SYNC_ACTOR } from "./writes.ts";

const STAMP = "2030-11-10T12:00:00.000Z";

const apiFor = (handlers: Record<string, unknown>): PlaidApi => {
  const fake = fakePlaid(handlers);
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

const page = (over: Record<string, unknown>) => ({
  added: [],
  modified: [],
  removed: [],
  next_cursor: "after",
  has_more: false,
  ...over,
});

const setup = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const ledger = d1Ledger(db, () => STAMP, undefined, SYNC_ACTOR);
  await ledger.upsertAccounts([makeAccount({ id: "plaid:acc_chk", externalId: "acc_chk" })]);
  const item = (await items.get("item-1")) as PlaidItem;
  let n = 0;
  const run = (api: PlaidApi, from: PlaidItem = item, target = ledger) =>
    syncItemTransactions(
      {
        api,
        db,
        items,
        runs: syncRuns(db),
        ledger: target,
        now: () => STAMP,
        newId: () => `run-${++n}`,
      },
      from,
    );
  const cursor = async () => (await items.get("item-1"))?.cursor ?? null;
  const count = async () =>
    (await db.prepare("SELECT COUNT(*) AS n FROM transactions").first<{ n: number }>())?.n;
  return { db, items, item, ledger, run, cursor, count };
};

const many = (count: number, offset = 0) =>
  Array.from({ length: count }, (_, i) => plaidTx(`t${i + offset}`, { amount: i + 1 }));

it("saves the cursor and records the run after every chunk commits", async () => {
  const { db, run, cursor, count } = await setup();
  const result = await run(apiFor({ "/transactions/sync": page({ added: many(450) }) }));
  expect(await count()).toBe(450);
  expect(await cursor()).toBe("after");
  const stored = await syncRuns(db).get(result.runId ?? "");
  expect(stored).toMatchObject({ cursorBefore: null, cursorAfter: "after", finishedAt: STAMP });
  const batches = await db
    .prepare("SELECT COUNT(*) AS n FROM change_batches WHERE session_id = ?")
    .bind(result.runId)
    .first<{ n: number }>();
  expect(batches?.n).toBeGreaterThanOrEqual(3);
});

it("labels each batch of the run with the item, the bank and its counts", async () => {
  const { ledger, run } = await setup();
  await run(apiFor({ "/transactions/sync": page({ added: many(250) }) }));
  const { runId } = await run(
    apiFor({
      "/transactions/sync": page({
        added: [plaidTx("t900")],
        modified: [plaidTx("t1", { amount: 99 })],
        removed: [{ transaction_id: "t2" }],
      }),
    }),
  );
  const page2 = await ledger.changes(null, 10, { sessionId: runId ?? "" });
  const syncs = page2.batches.filter((b) => b.actor.kind === "sync");
  expect(syncs.every((b) => b.connectionId === "item-1")).toBe(true);
  expect(syncs[0]?.actor).toEqual({ kind: "sync", source: "plaid", name: "Test Bank" });
  const total = syncs.reduce(
    (sum, b) => ({
      added: sum.added + (b.counts?.added ?? 0),
      updated: sum.updated + (b.counts?.updated ?? 0),
      removed: sum.removed + (b.counts?.removed ?? 0),
    }),
    { added: 0, updated: 0, removed: 0 },
  );
  expect(total).toEqual({ added: 1, updated: 1, removed: 1 });
});

it("records no run when a sync changes nothing, so Undo stays on the last real run", async () => {
  const { db, item, run, cursor } = await setup();
  const first = await run(apiFor({ "/transactions/sync": page({ added: many(2) }) }));
  const empty = await run(apiFor({ "/transactions/sync": page({ next_cursor: "later" }) }), {
    ...item,
    cursor: "after",
  });
  expect(empty.runId).toBeNull();
  expect(await cursor()).toBe("later");
  expect((await syncRuns(db).newest("item-1"))?.id).toBe(first.runId);
});

it("keeps the old cursor when a chunk fails, and a replay changes nothing twice", async () => {
  const { db, ledger, run, cursor, count } = await setup();
  const api = apiFor({ "/transactions/sync": page({ added: many(450) }) });
  let calls = 0;
  const crashing = {
    ...ledger,
    run: ((command, input, options) => {
      if (++calls === 2) throw new Error("worker died");
      return ledger.run(command, input, options);
    }) as typeof ledger.run,
  };
  await expect(run(api, undefined, crashing)).rejects.toThrow("worker died");
  expect(await cursor()).toBeNull();
  expect(await count()).toBe(200);
  await run(api);
  expect(await count()).toBe(450);
  const before = await db.prepare("SELECT COUNT(*) AS n FROM change_rows").first<{ n: number }>();
  const replay = await run(api);
  expect(replay.counts.changed).toBe(0);
  const after = await db.prepare("SELECT COUNT(*) AS n FROM change_rows").first<{ n: number }>();
  expect(after?.n).toBe(before?.n);
});

it("carries a pending row's state when its posted row sits past a chunk boundary", async () => {
  const { db, item, ledger, run, count } = await setup();
  await run(
    apiFor({ "/transactions/sync": page({ added: [plaidTx("pend", { pending: true })] }) }),
  );
  await ledger.setOverride("plaid:pend", { notes: "kept" });
  const posted = plaidTx("posted", { pending_transaction_id: "pend" });
  await run(
    apiFor({
      "/transactions/sync": page({
        added: [...many(200), posted],
        removed: [{ transaction_id: "pend" }],
      }),
    }),
    { ...item, cursor: "after" },
  );
  expect(await count()).toBe(201);
  const notes = await db
    .prepare("SELECT transaction_id, notes FROM transaction_overrides")
    .all<{ transaction_id: string; notes: string }>();
  expect(notes.results).toEqual([{ transaction_id: "plaid:posted", notes: "kept" }]);
});

it("restarts the fetch on a mutation during pagination", async () => {
  const { run, count } = await setup();
  let calls = 0;
  await run(
    apiFor({
      "/transactions/sync": () =>
        ++calls === 1
          ? plaidError("TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION")
          : page({ added: many(2) }),
    }),
  );
  expect(await count()).toBe(2);
});

it("drops a split when the bank flips the sign, and still advances the cursor", async () => {
  const { db, ledger, run, cursor } = await setup();
  await run(apiFor({ "/transactions/sync": page({ added: [plaidTx("t1", { amount: 100 })] }) }));
  const row = await ledger.transactionById("plaid:t1");
  const split = await ledger.run(splitTransaction, {
    id: "plaid:t1",
    account: row?.accountId ?? "",
    lines: [{ category_id: null, amount_cents: -6_000 }, { category_id: null }],
  });
  expect(split.ok).toBe(true);
  await run(
    apiFor({
      "/transactions/sync": page({
        modified: [plaidTx("t1", { amount: -50 })],
        next_cursor: "flipped",
      }),
    }),
  );
  expect(await cursor()).toBe("flipped");
  expect((await ledger.transactionById("plaid:t1"))?.splits).toBeUndefined();
  const overrides = await db
    .prepare("SELECT COUNT(*) AS n FROM transaction_overrides")
    .first<{ n: number }>();
  expect(overrides?.n).toBe(0);
});
