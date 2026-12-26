import { expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { syncRuns } from "./runs.ts";

it("a later run that wrote nothing does not stand in front of the one before it", async () => {
  const world = await linkWorld(2);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync({
    added: [plaidTx("l1", { account_id: "acc_chk", amount: 9, date: "2030-11-09" })],
  });
  const runs = syncRuns(world.db);
  const wrote = await runs.newest("item-1");
  await runs.start("failed", "item-1", wrote?.cursorAfter ?? null, "2031-01-01T00:00:00.000Z");
  expect((await runs.newest("item-1"))?.id).toBe(wrote?.id);
  expect((await world.send(`/runs/${wrote?.id}/undo`, {})).status).toBe(200);
});
