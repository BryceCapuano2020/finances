import { categoryMonthly, findTransferPairs, merchantMonthly } from "@finances/core";
import { describe, expect, it } from "vitest";
import { linkWorld, PICKS } from "../../../test/plaid/link-world.ts";
import { plaidTx } from "../../../test/plaid/rows.ts";
import { runSync } from "../../sync.ts";

const MOVE = { date: "2030-11-09", name: "Transfer", merchant_name: "Transfer" };
const OUT = plaidTx("out", {
  ...MOVE,
  account_id: "acc_chk",
  amount: 250,
  personal_finance_category: {
    primary: "TRANSFER_OUT",
    detailed: "TRANSFER_OUT_ACCOUNT_TRANSFER",
  },
});
const IN = plaidTx("in", {
  ...MOVE,
  account_id: "acc_sav",
  amount: -250,
  personal_finance_category: { primary: "TRANSFER_IN", detailed: "TRANSFER_IN_ACCOUNT_TRANSFER" },
});

const suggested = async () => {
  const world = await linkWorld(5);
  await world.send("/items/item-1/confirm", PICKS);
  const detect = () => runSync(world.ledger, [], "2030-11-10");
  const read = () => world.ledger.snapshot("2030-01-01", "2030-11-10");
  const pairs = async () =>
    findTransferPairs(await read()).map((p) => `${p.outId} ${p.inId} ${p.confirmed}`);
  const undoNewest = async () => {
    const run = await world.db
      .prepare("SELECT id FROM plaid_sync_runs ORDER BY rowid DESC LIMIT 1")
      .first<{ id: string }>();
    expect((await world.send(`/runs/${run?.id}/undo`, {})).status).toBe(200);
    await world.send("/items/item-1/resume", {});
  };
  const dismiss = async () => {
    const [pair] = (await read()).transferPairs ?? [];
    expect(pair).toBeDefined();
    await world.ledger.deleteTransferPair(pair?.id ?? "");
  };
  return { ...world, read, detect, pairs, undoNewest, dismiss };
};

const PAIR = "plaid:out plaid:in false";

describe("a dismissed transfer suggestion", () => {
  it("counts its money out on the category page and the merchant page", async () => {
    const world = await suggested();
    await world.sync({ added: [OUT, { ...IN, name: "Deposit", merchant_name: "Deposit" }] });
    await world.db
      .prepare("UPDATE transactions SET category_id = 'food' WHERE id = 'plaid:out'")
      .run();
    await world.detect();
    const pages = async () => {
      const snapshot = await world.read();
      return [
        categoryMonthly(snapshot, "food", "2030-11").at(-1)?.cents ?? 0,
        merchantMonthly(snapshot, "Transfer", "2030-11-10").at(-1)?.cents ?? 0,
      ];
    };
    const [category = 0, merchant = 0] = await pages();
    await world.dismiss();
    expect(await pages()).toEqual([category + 25_000, merchant + 25_000]);
  });

  it("is not suggested again by what a screen works out", async () => {
    const world = await suggested();
    await world.sync({ added: [OUT, IN] });
    await world.detect();
    expect(await world.pairs()).toContain(PAIR);
    await world.dismiss();
    expect(await world.pairs()).not.toContain(PAIR);
  });

  it.each([
    ["both rows come back", [[OUT, IN]]],
    ["one row comes back", [[OUT], [IN]]],
  ])("stays dismissed when %s", async (_, runs) => {
    const world = await suggested();
    for (const added of runs) await world.sync({ added });
    await world.detect();
    expect(await world.pairs()).toContain(PAIR);
    await world.dismiss();
    await world.undoNewest();
    await world.sync({ added: runs.at(-1) ?? [] });
    await world.detect();
    expect(await world.pairs()).not.toContain(PAIR);
  });

  it("stays dismissed when the run is undone twice", async () => {
    const world = await suggested();
    await world.sync({ added: [OUT, IN] });
    await world.detect();
    await world.dismiss();
    for (let i = 0; i < 2; i++) {
      await world.undoNewest();
      await world.sync({ added: [OUT, IN] });
      await world.detect();
    }
    expect(await world.pairs()).not.toContain(PAIR);
  });

  it("comes back when the dismissal was undone first", async () => {
    const world = await suggested();
    await world.sync({ added: [OUT, IN] });
    await world.detect();
    await world.dismiss();
    const batch = await world.db
      .prepare("SELECT id FROM change_batches ORDER BY seq DESC LIMIT 1")
      .first<{ id: string }>();
    await world.ledger.undoChange(batch?.id ?? "", false);
    await world.undoNewest();
    await world.sync({ added: [OUT, IN] });
    await world.detect();
    expect(await world.pairs()).toContain(PAIR);
  });

  it("is linked again when the owner confirmed it after dismissing", async () => {
    const world = await suggested();
    await world.sync({ added: [OUT, IN] });
    await world.detect();
    await world.dismiss();
    await world.ledger.confirmTransferPair("plaid:out", "plaid:in");
    await world.dismiss();
    await world.ledger.confirmTransferPair("plaid:out", "plaid:in");
    expect(await world.pairs()).toContain("plaid:out plaid:in true");
    await world.detect();
    expect(await world.pairs()).toContain("plaid:out plaid:in true");
  });
});
