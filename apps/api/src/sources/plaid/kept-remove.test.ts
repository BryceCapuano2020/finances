import { expect, it } from "vitest";
import { heldWorld } from "../../../test/plaid/held-world.ts";

it("drops the kept edits of a bank that is removed, without a history entry", async () => {
  const world = await heldWorld([]);
  await world.db
    .prepare(
      "INSERT INTO kept_pending_edits VALUES ('plaid:p1', 'plaid:chk', '2030-01-01', -100, 'Shop', 'SHOP', ?)",
    )
    .bind(JSON.stringify({ base: {}, override: null, tags: [], flag: null, split: null }))
    .run();
  const logged = () =>
    world.column("SELECT tbl AS v FROM change_rows WHERE tbl = 'kept_pending_edits'");
  await world.send("/items/item-1/remove", {});
  expect(await logged()).toEqual([]);
  const left = await world.db.prepare("SELECT COUNT(*) AS n FROM kept_pending_edits").first();
  expect(left).toEqual({ n: 0 });
});
