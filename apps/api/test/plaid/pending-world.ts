import { linkTransactions, splitTransaction, updateTransaction } from "@finances/core";
import { d1Ledger } from "../../src/db/ledger.ts";
import type { PlaidItem } from "../../src/sources/plaid/items.ts";
import type { PlaidTransaction } from "../../src/sources/plaid/map.ts";
import { syncRuns } from "../../src/sources/plaid/runs.ts";
import { syncItemTransactions } from "../../src/sources/plaid/sync-item.ts";
import { SYNC_ACTOR } from "../../src/sources/plaid/writes.ts";
import { makeAccount, makeCategory } from "../builders.ts";
import { testD1 } from "../d1.ts";
import { seedItem } from "./fake.ts";
import { plaidTx } from "./rows.ts";

const STAMP = "2030-11-10T12:00:00.000Z";

export const charge = (id: string, over: Partial<PlaidTransaction> = {}) =>
  plaidTx(id, { date: "2030-11-02", pending: true, ...over });

export const posted = (id: string, over: Partial<PlaidTransaction> = {}) =>
  plaidTx(id, { date: "2030-11-03", pending: false, ...over });

export interface Events {
  added?: PlaidTransaction[];
  removed?: string[];
}

export const pendingWorld = async () => {
  const db = testD1();
  const items = await seedItem(db);
  const bank = d1Ledger(db, () => STAMP, undefined, SYNC_ACTOR);
  const user = d1Ledger(db, () => STAMP);
  await bank.upsertAccounts([makeAccount({ id: "plaid:acc_chk", externalId: "acc_chk" })]);
  await bank.upsertCategories([
    makeCategory({ id: "food" }),
    makeCategory({ id: "fun", name: "Fun" }),
  ]);
  const item = (await items.get("item-1")) as PlaidItem;
  let n = 0;
  const sync = ({ added = [], removed = [] }: Events) =>
    syncItemTransactions(
      {
        api: async () =>
          ({
            added,
            modified: [],
            removed: removed.map((transaction_id) => ({ transaction_id })),
            next_cursor: `c${n}`,
            has_more: false,
          }) as never,
        db,
        items,
        runs: syncRuns(db),
        ledger: bank,
        now: () => STAMP,
        newId: () => `run-${++n}`,
      },
      item,
    );
  const all = async (sql: string) => (await db.prepare(sql).all<Record<string, unknown>>()).results;
  const run = async (command: Parameters<typeof user.run>[0], input: unknown) => {
    const outcome = await user.run(command, input);
    if (!outcome.ok) throw new Error(outcome.message);
  };
  const edit = (id: string, set: Record<string, unknown>) =>
    run(updateTransaction, { id: `plaid:${id}`, set });
  const split = (id: string) =>
    run(splitTransaction, {
      id: `plaid:${id}`,
      account: "plaid:acc_chk",
      lines: [
        { category_id: "food", amount_cents: -1000 },
        { category_id: "fun", amount_cents: -250 },
      ],
    });
  const link = (kind: "payback" | "transfer", a: string, b: string) =>
    run(linkTransactions, {
      kind,
      action: "link",
      ...(kind === "payback"
        ? { charge_id: `plaid:${a}`, payback_id: `plaid:${b}`, charge_kind: "expense" }
        : { out_id: `plaid:${a}`, in_id: `plaid:${b}` }),
    });
  const tag = async (id: string) => {
    const made = await user.createTag("Trip");
    await user.setTransactionTags(`plaid:${id}`, [made.id]);
  };
  const state = async () => ({
    rows: await all("SELECT id, pending, notes, reviewed, merchant FROM transactions ORDER BY id"),
    overrides: await all(
      "SELECT transaction_id, category_id, notes, reviewed, count_as_spending, merchant, date FROM transaction_overrides ORDER BY transaction_id",
    ),
    tags: await all("SELECT transaction_id FROM transaction_tags ORDER BY transaction_id"),
    splits: await all("SELECT transaction_id, lines_json FROM transaction_splits ORDER BY 1"),
    paybacks: await all("SELECT charge_id, payback_id, confirmed FROM payback_links ORDER BY 1"),
    transfers: await all("SELECT out_id, in_id, confirmed FROM transfer_pairs ORDER BY 1"),
  });
  const kept = async () =>
    (await all("SELECT transaction_id FROM kept_pending_edits ORDER BY 1")).map(
      (r) => r.transaction_id,
    );
  return { db, user, bank, sync, edit, split, link, tag, state, kept, all };
};
