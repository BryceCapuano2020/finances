import { updateTransaction } from "@finances/core";
import { expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { ledgerRoutes } from "../../routes/ledger.ts";

it("undoing the sync that removed an edited row frees the edit to be undone", async () => {
  const world = await linkWorld(2);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync({
    added: [plaidTx("l1", { account_id: "acc_chk", amount: 9, date: "2030-11-09" })],
  });
  const edit = await world.ledger.run(updateTransaction, {
    id: "plaid:l1",
    set: { notes: "Mine" },
  });
  const change = edit.ok ? edit.plan.changeId : null;
  await world.sync({ removed: [{ transaction_id: "l1", account_id: "acc_chk" }] });
  const app = ledgerRoutes(() => world.ledger);
  const undoEdit = async () =>
    (await app.request(`/changes/${change}/undo`, { method: "POST" })).status;
  expect(await undoEdit()).toBe(409);
  const run = await world.db
    .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
    .first<{ id: string }>();
  expect((await world.send(`/runs/${run?.id}/undo`, {})).status).toBe(200);
  expect(await undoEdit()).toBe(200);
});
