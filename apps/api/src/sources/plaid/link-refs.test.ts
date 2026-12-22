import { expect, it } from "vitest";
import "../../../test/cloudflare-workers.ts";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";

const criteria = (accountId: string) =>
  JSON.stringify({ merchant: { op: "eq", value: "Shop 1" }, accountIds: [accountId] });

it("moves rules, saved filters and schedule entries to the linked account", async () => {
  const world = await linkWorld(3);
  await world.db.batch([
    world.db
      .prepare(
        "INSERT INTO rules (id, source, criteria_json, actions_json, position) VALUES ('r1', 'manual', ?, '{}', 0)",
      )
      .bind(criteria("monarch:m1")),
    world.db
      .prepare("INSERT INTO saved_filters (id, name, query_json) VALUES ('f1', 'Joint', ?)")
      .bind(JSON.stringify({ accountIds: ["monarch:m1"] })),
    world.db.prepare(
      `INSERT INTO schedule_entries (id, kind, name, payees_json, account_id, amount_cents,
         amount_varies, cadence_json, anchor, state, updated_at)
       VALUES ('manual:e1', 'bill', 'Shop 1', '["Shop 1"]', 'monarch:m1', -500, 0,
         '{"every":"month","interval":1,"day":5}', '2030-01-05', 'confirmed', 'x')`,
    ),
  ]);
  expect((await world.send("/items/item-1/confirm", PICKS)).status).toBe(202);
  const rule = await world.db.prepare("SELECT criteria_json FROM rules").first("criteria_json");
  expect(rule).toBe(criteria("plaid:acc_chk"));
  const filter = await world.db.prepare("SELECT query_json FROM saved_filters").first("query_json");
  expect(filter).toBe(JSON.stringify({ accountIds: ["plaid:acc_chk"] }));
  const account = await world.db
    .prepare("SELECT account_id FROM schedule_entries WHERE id = 'manual:e1'")
    .first("account_id");
  expect(account).toBe("plaid:acc_chk");
});
