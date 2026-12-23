import { splitTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";

const tx = (id: string, over: Record<string, unknown> = {}) =>
  plaidTx(id, { account_id: "acc_chk", amount: 9, date: "2030-11-09", ...over });

const posting = {
  added: [tx("n1", { pending_transaction_id: "p1" })],
  removed: [{ transaction_id: "p1" }],
};

type World = Awaited<ReturnType<typeof linkWorld>>;

const undone = async (
  before: object,
  after: (w: World) => Promise<unknown>,
  first: (w: World) => Promise<unknown> = async () => {},
) => {
  const world = await linkWorld(5);
  await world.send("/items/item-1/confirm", PICKS);
  await world.sync({ added: [tx("p1", { pending: true })] });
  await world.ledger.setOverride("plaid:p1", before);
  await first(world);
  await world.sync(posting);
  expect(await after(world)).not.toMatchObject({ ok: false });
  const run = await world.db
    .prepare("SELECT id FROM plaid_sync_runs ORDER BY started_at DESC, rowid DESC")
    .first<{ id: string }>();
  await world.send(`/runs/${run?.id}/undo`, {});
  await world.send("/items/item-1/resume", {});
  const of = async (table: string) =>
    (await world.db
      .prepare(`SELECT * FROM ${table} WHERE transaction_id = 'plaid:n1'`)
      .first<Record<string, unknown>>()) ?? {};
  return { override: await of("transaction_overrides"), split: await of("transaction_splits") };
};

const edit = (patch: object) => (w: World) => w.ledger.setOverride("plaid:n1", patch);

describe("what was set on a posted row before its sync run was undone", () => {
  it("wins over the older copy on the pending row", async () => {
    const { override } = await undone({ notes: "old" }, edit({ notes: "newer" }));
    expect(override.notes).toBe("newer");
  });

  it("leaves the other fields of the pending row", async () => {
    const before = { notes: "old", merchant: "Old name" };
    const { override } = await undone(before, edit({ notes: "newer" }));
    expect(override).toMatchObject({ notes: "newer", merchant: "Old name" });
  });

  it("stays beside an older field it did not replace", async () => {
    const { override } = await undone({ notes: "old" }, edit({ merchant: "New name" }));
    expect(override).toMatchObject({ notes: "old", merchant: "New name" });
  });

  it("keeps the newer split over the one on the pending row", async () => {
    const split = (id: string, first: number) => (w: World) =>
      w.ledger.run(splitTransaction, {
        id,
        account: "plaid:acc_chk",
        lines: [
          { category_id: "food", amount_cents: first },
          { category_id: "food", amount_cents: -900 - first },
        ],
      });
    const after = await undone({ notes: "old" }, split("plaid:n1", -100), split("plaid:p1", -300));
    expect(String(after.split.lines_json)).toContain("-100");
  });
});
