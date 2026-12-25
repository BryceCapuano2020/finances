import { describe, expect, it } from "vitest";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { allEarlierAccounts, openEarlierAccounts } from "../../../sources/plaid/link-preview.ts";

const WALLET = { name: "Wallet", type: "cash", balance_cents: 5_000 };

describe("an account made by hand", () => {
  const made = async () => {
    const f = await writeFixture();
    const before = await f.dump();
    const outcome = await f.call("create_account", WALLET);
    const account = (await f.ledger.accounts()).find((a) => a.name === "Wallet");
    if (!account) throw new Error(JSON.stringify(outcome));
    return { ...f, before, account, outcome };
  };

  it("starts at its starting balance and records one day of history", async () => {
    const f = await made();
    expect(f.account).toMatchObject({ source: "manual", type: "cash", balanceCents: 5_000 });
    expect(f.account.openedOn).toBeDefined();
    const history = (await f.ledger.accountBalances()).filter((b) => b.accountId === f.account.id);
    expect(history.map((b) => [b.date, b.balanceCents])).toEqual([[f.account.openedOn, 5_000]]);
  });

  it("goes with one Undo", async () => {
    const f = await made();
    const change = (await f.ledger.changes(null, 1)).batches[0];
    expect((await f.ledger.undoChange(change?.id ?? "", false)).kind).toBe("done");
    expect(await f.dump()).toEqual(f.before);
  });

  it("refuses a name already used", async () => {
    const f = await made();
    expect(await f.call("create_account", WALLET)).toMatchObject({ ok: false });
  });

  it("stores what is owed on a card as debt", async () => {
    const f = await writeFixture();
    await f.call("create_account", { name: "Store card", type: "credit", balance_cents: 900 });
    const card = (await f.ledger.accounts()).find((a) => a.name === "Store card");
    expect(card?.balanceCents).toBe(-900);
  });

  it("closes, and is deleted only when empty", async () => {
    const f = await made();
    expect(await f.call("delete_account", { account: "Wallet" })).toMatchObject({
      ok: true,
    });
    expect((await f.ledger.accounts()).map((a) => a.id)).not.toContain(f.account.id);
    const g = await made();
    expect(await g.call("update_account", { account: "Wallet", closed: true })).toMatchObject({
      ok: true,
    });
  });

  it("keeps an account a rule names", async () => {
    const f = await made();
    const rule = await f.call("save_rule", {
      criteria: { accountIds: [f.account.id] },
      actions: { setCategoryId: "Household" },
    });
    expect(rule).toMatchObject({ ok: true });
    expect(await f.call("delete_account", { account: "Wallet" })).toMatchObject({
      ok: false,
    });
  });

  it("keeps an account a bill names", async () => {
    const f = await made();
    const entry = {
      kind: "bill",
      name: "Water Works",
      amount_cents: -4_000,
      cadence: { every: "month", interval: 1, day: 3 },
      anchor: "2030-01-03",
      account_id: f.account.id,
    };
    expect(await f.call("save_schedule_entry", { entries: [entry] })).toMatchObject({ ok: true });
    expect(await f.call("delete_account", { account: "Wallet" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    });
  });

  it("is never offered when a bank is linked", async () => {
    const f = await made();
    const offered = [...(await allEarlierAccounts(f.db)), ...(await openEarlierAccounts(f.db))];
    expect(offered.map((a) => a.id)).not.toContain(f.account.id);
  });

  it("never deletes an account a feed made", async () => {
    const f = await writeFixture();
    expect(await f.call("delete_account", { account: "Card" })).toMatchObject({ ok: false });
  });
});
