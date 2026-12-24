import { describe, expect, it } from "vitest";
import { arrival, heldWorld } from "../../../test/plaid/held-world.ts";

const REFUSED = { error: "Linking is running", stale: true };

const takeBack = (db: D1Database) =>
  db
    .prepare(`UPDATE plaid_link_steps SET command = 'rollback', input_json = '{"error":null}'`)
    .run();

describe("a pick sent while a match at a live bank is being taken back", () => {
  const taking = async () => {
    const world = await heldWorld([arrival("new"), arrival("other", { mask: "3333" })]);
    await world.sync();
    await world.claim({ matches: { "plaid:new": "monarch:new" } });
    await takeBack(world.db);
    return world;
  };

  it.each([
    ["another account", { "plaid:new": "monarch:other" }],
    ["a new account", { "plaid:new": null }],
    ["the same account", { "plaid:new": "monarch:new" }],
    ["a second waiting account", { "plaid:other": "monarch:other" }],
  ])("is refused at once for %s", async (_, matches) => {
    const world = await taking();
    const res = await world.send("/items/item-1/confirm", { matches });
    expect({ status: res.status, body: await res.json() }).toEqual({ status: 409, body: REFUSED });
  });

  it("is refused when the take-back began after the match was marked done", async () => {
    const world = await taking();
    await world.db
      .prepare("UPDATE plaid_held_accounts SET matched_at = ? WHERE session_id IS NOT NULL")
      .bind("2030-11-20T12:00:00.000Z")
      .run();
    const res = await world.send("/items/item-1/confirm", {
      matches: { "plaid:new": "monarch:new" },
    });
    expect({ status: res.status, body: await res.json() }).toEqual({ status: 409, body: REFUSED });
  });

  it("still takes the press that only finishes it, and then takes the new pick", async () => {
    const world = await taking();
    expect((await world.send("/items/item-1/confirm", { matches: {} })).status).toBe(202);
    const again = await world.send("/items/item-1/confirm", {
      matches: { "plaid:new": "monarch:new" },
    });
    expect(again.status).toBe(202);
    expect(await world.column("SELECT account_id AS v FROM transactions")).toContain("plaid:new");
  });
});
