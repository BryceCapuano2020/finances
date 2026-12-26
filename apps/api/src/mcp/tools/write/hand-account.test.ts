import { accountRowName } from "@finances/core";
import { describe, expect, it } from "vitest";
import { writeFixture } from "../../../../test/mcp/write-fixture.ts";
import { deleteAllRows } from "../../../db/write/erase.ts";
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

  it("numbers the second of two accounts an Undo leaves with one name", async () => {
    const f = await made();
    await f.call("delete_account", { account: "Wallet" });
    const change = (await f.ledger.changes(null, 1)).batches[0];
    await f.call("create_account", WALLET);
    expect((await f.ledger.undoChange(change?.id ?? "", false)).kind).toBe("done");
    const listed = (await f.ledger.accounts()).filter((a) => a.name === "Wallet");
    expect(listed.map((a) => accountRowName(a)).sort()).toEqual(["Wallet", "Wallet 2"]);
    expect(await f.call("delete_account", { account: "Wallet" })).toMatchObject({
      ok: false,
      error: { code: "ambiguous_name" },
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

describe("a charge added by hand", () => {
  const CHARGE = { merchant: "Stall", amount_cents: -450 };
  const made = async (extra: object = {}) => {
    const f = await writeFixture();
    const before = await f.dump();
    const args = { new_account: "Cash", balance_now_cents: 2_000, ...CHARGE, ...extra };
    const outcome = await f.call("add_transaction", args);
    const account = (await f.ledger.accounts()).find((a) => a.name === "Cash");
    if (!account) throw new Error(JSON.stringify(outcome));
    const rows = () => f.ledger.transactions({ accountIds: [account.id], limit: 50 });
    const balance = async () =>
      (await f.ledger.accounts()).find((a) => a.id === account.id)?.balanceCents;
    return { ...f, before, account, rows, balance };
  };

  it("makes the account and the row in one change", async () => {
    const f = await made();
    expect(await f.balance()).toBe(2_000);
    expect(await f.rows()).toMatchObject([{ amountCents: -450, merchant: "Stall" }]);
    const change = (await f.ledger.changes(null, 1)).batches[0];
    expect((await f.ledger.undoChange(change?.id ?? "", false)).kind).toBe("done");
    expect(await f.dump()).toEqual(f.before);
  });

  it("moves the balance through an edit, a back date, a delete and Undo", async () => {
    const f = await made();
    const add = { account: "Cash", merchant: "Refund", amount_cents: 1_000, date: "2030-01-02" };
    expect(await f.call("add_transaction", add)).toMatchObject({ ok: true });
    expect(await f.balance()).toBe(3_000);
    const history = (await f.ledger.accountBalances()).filter((b) => b.accountId === f.account.id);
    expect(history.map((b) => b.balanceCents)).toEqual([3_450, 3_000]);
    const id = (await f.rows()).find((r) => r.amountCents === -450)?.id ?? "";
    await f.call("delete_transactions", { ids: [id] });
    expect(await f.balance()).toBe(3_450);
    const change = (await f.ledger.changes(null, 1)).batches[0];
    await f.ledger.undoChange(change?.id ?? "", false);
    expect(await f.balance()).toBe(3_000);
  });

  it("keeps a chosen category and marks the row reviewed", async () => {
    const f = await made({ category: "Household" });
    expect(await f.rows()).toMatchObject([
      { categoryId: "c2", categoryFromUser: true, reviewed: true },
    ]);
  });

  it("runs the rules over a row with no category", async () => {
    const f = await writeFixture();
    await f.call("save_rule", {
      criteria: { merchant: { op: "contains", value: "Stall" } },
      actions: { setCategoryId: "Household" },
    });
    await f.call("add_transaction", { new_account: "Cash", ...CHARGE });
    const rows = await f.ledger.transactions({ limit: 500 });
    expect(rows.find((r) => r.merchant === "Stall")).toMatchObject({
      categoryId: "c2",
      reviewed: false,
    });
  });

  it("refuses a linked account, a date ahead and an amount of zero", async () => {
    const f = await made();
    for (const args of [
      { account: "Card", ...CHARGE },
      { account: "Cash", ...CHARGE, date: "2031-01-01" },
      { account: "Cash", merchant: "Stall", amount_cents: 0 },
      { new_account: "Cash", ...CHARGE },
    ])
      expect(await f.call("add_transaction", args)).toMatchObject({ ok: false });
  });

  it("never merges a row added by hand, either way round", async () => {
    const f = await made();
    const hand = (await f.rows())[0]?.id ?? "";
    for (const [keep_id, remove_id] of [
      ["t6", hand],
      [hand, "t6"],
    ])
      expect(await f.call("merge_transactions", { pairs: [{ keep_id, remove_id }] })).toMatchObject(
        {
          ok: false,
          error: { message: "a row added by hand is never merged" },
        },
      );
  });

  it.each([
    ["a charge with cash now", -450, 2_000, 2_000, 2_450],
    ["a charge with nothing said", -450, undefined, 0, 450],
    ["income with cash now", 1_000, 1_500, 1_500, 500],
    ["income with nothing said", 1_000, undefined, 0, -1_000],
  ])("starts a new account from %s", async (_, amount_cents, now, held, started) => {
    const f = await writeFixture();
    const given = now === undefined ? {} : { balance_now_cents: now };
    const args = { new_account: "Cash", merchant: "Stall", amount_cents, ...given };
    expect(await f.call("add_transaction", args)).toMatchObject({ ok: true });
    const account = (await f.ledger.accounts()).find((a) => a.name === "Cash");
    expect(account?.balanceCents).toBe(held);
    const id = (await f.ledger.transactions({ accountIds: [account?.id ?? ""], limit: 5 }))[0]?.id;
    await f.call("delete_transactions", { ids: [id] });
    const after = (await f.ledger.accounts()).find((a) => a.name === "Cash");
    expect(after?.balanceCents).toBe(started);
  });
});

describe("a day typed wrong", () => {
  it("is refused when added and when edited", async () => {
    const f = await writeFixture();
    const args = { new_account: "Cash", merchant: "Stall", amount_cents: -450 };
    const early = { ...args, date: "0206-02-01" };
    expect(await f.call("add_transaction", early)).toMatchObject({ ok: false });
    expect(await f.call("add_transaction", args)).toMatchObject({ ok: true });
    const [row] = (await f.ledger.transactions({ limit: 500 })).filter(
      (t) => t.merchant === "Stall",
    );
    const moved = { ids: [row?.id], set: { date: "1999-12-31" } };
    expect(await f.call("update_transactions", moved)).toMatchObject({ ok: false });
  });
});

const idOf = async (f: Awaited<ReturnType<typeof writeFixture>>, name: string) =>
  (await f.ledger.snapshot("0000-01-01", "9999-12-31")).categories.find((c) => c.name === name)?.id;

describe("setting the balance of an account made by hand", () => {
  const made = async () => {
    const f = await writeFixture();
    await f.call("create_account", { name: "Wallet", type: "cash", balance_cents: 5_000 });
    const account = async () =>
      (await f.ledger.accounts()).find((a) => a.name === "Wallet") as { balanceCents: number };
    const set = (balance_cents: number) =>
      f.call("set_balance", { account: "Wallet", balance_cents });
    const rows = async () =>
      (await f.ledger.transactions({ limit: 500 })).filter(
        (t) => t.merchant === "Balance correction",
      );
    const flows = async () => (await f.call("get_cash_flow", {})) as unknown;
    return { ...f, account, set, rows, flows };
  };

  it("writes a visible row that one Undo removes", async () => {
    const f = await made();
    const first = await f.set(1);
    await f.ledger.undoChange(first.ok ? String(first.value.change_id) : "", false);
    const before = await f.dump();
    expect(await f.set(3_200)).toMatchObject({ ok: true });
    expect((await f.account()).balanceCents).toBe(3_200);
    expect(await f.rows()).toMatchObject([
      { amountCents: -1_800, categoryId: "balance-correction", reviewed: true },
    ]);
    const change = (await f.ledger.changes(null, 1)).batches[0];
    expect((await f.ledger.undoChange(change?.id ?? "", false)).kind).toBe("done");
    expect(await f.dump()).toEqual(before);
  });

  it.each([
    ["the first", [0, 1]],
    ["the second", [1, 0]],
  ])("is undone in any order, %s first", async (_, order) => {
    const f = await made();
    await f.call("create_account", { name: "Tin", type: "cash", balance_cents: 1_000 });
    const answers = [
      await f.set(3_200),
      await f.call("set_balance", { account: "Tin", balance_cents: 400 }),
    ];
    const ids = answers.map((a) => (a.ok ? String(a.value.change_id) : ""));
    for (const n of order)
      expect((await f.ledger.undoChange(ids[n] as string, false)).kind).toBe("done");
    expect(await f.rows()).toEqual([]);
  });

  const category = async (f: Awaited<ReturnType<typeof made>>) =>
    (await f.ledger.snapshot("0000-01-01", "9999-12-31")).categories.find(
      (c) => c.id === "balance-correction",
    );

  it("keeps the name a person gave the category", async () => {
    const f = await made();
    await f.set(3_200);
    const renamed = { id: "balance-correction", name: "Count again" };
    expect(await f.call("save_category", renamed)).toMatchObject({ ok: true });
    await f.set(3_100);
    expect((await category(f))?.name).toBe("Count again");
  });

  it("makes the category again after it was merged away", async () => {
    const f = await made();
    await f.set(3_200);
    await f.call("save_category", { name: "Moves", group: "Transfers", kind: "transfer" });
    await f.ledger.mergeCategory("balance-correction", (await idOf(f, "Moves")) ?? "");
    expect(await category(f)).toBeUndefined();
    expect(await f.set(3_100)).toMatchObject({ ok: true });
    expect((await category(f))?.name).toBe("Balance correction");
    expect((await f.rows()).at(0)?.categoryId).toBe("balance-correction");
  });

  it("makes the category again after all data was deleted", async () => {
    const f = await made();
    await f.set(3_200);
    await deleteAllRows(f.db);
    await f.call("create_account", { name: "Wallet", type: "cash", balance_cents: 5_000 });
    expect(await f.set(3_100)).toMatchObject({ ok: true });
    expect((await category(f))?.name).toBe("Balance correction");
  });

  it("is neither spending nor income", async () => {
    const f = await made();
    await f.set(3_200);
    const spent = await f.flows();
    await f.set(9_900);
    expect(await f.flows()).toEqual(spent);
  });

  it("stays no spending after the category was filed as spending", async () => {
    const f = await made();
    await f.set(3_200);
    const filed = { id: "balance-correction", kind: "expense" };
    expect(await f.call("save_category", filed)).toMatchObject({ ok: true });
    await f.set(3_100);
    const kinds = (await f.ledger.snapshot("0000-01-01", "9999-12-31")).categories;
    expect(kinds.find((c) => c.id === "balance-correction")?.kind).toBe("transfer");
  });

  it("writes one correction for two calls at once", async () => {
    const f = await made();
    const answers = await Promise.all([f.set(3_200), f.set(3_200)]);
    expect(answers.map((r) => r.ok)).toEqual([true, true]);
    expect((await f.account()).balanceCents).toBe(3_200);
    expect(await f.rows()).toHaveLength(1);
  });

  it("writes nothing for the balance it has, and refuses an account a feed made", async () => {
    const f = await made();
    expect(await f.set(5_000)).toMatchObject({ ok: true, value: { change_id: null } });
    expect(await f.rows()).toEqual([]);
    expect(await f.call("set_balance", { account: "Card", balance_cents: 1 })).toMatchObject({
      ok: false,
    });
  });
});

describe("an assistant that lost the answer", () => {
  it("adds one row by sending the same idempotency_key", async () => {
    const f = await writeFixture();
    const args = { new_account: "Cash", merchant: "Stall", amount_cents: -450 };
    const call = () => f.call("add_transaction", { ...args, idempotency_key: "once-1" });
    const first = await call();
    expect(await call()).toMatchObject({
      ok: true,
      value: { change_id: first.ok ? first.value.change_id : "" },
    });
    const rows = await f.ledger.transactions({ limit: 500 });
    expect(rows.filter((t) => t.merchant === "Stall")).toHaveLength(1);
  });
});
