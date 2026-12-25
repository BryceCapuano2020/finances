import { type AddTransaction, addTransaction } from "@finances/core";
import { describe, expect, it } from "vitest";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const TODAY = "2030-01-10";

const ENTRY: AddTransaction = {
  id: "hand:r",
  account_id: "hand:jar",
  date: TODAY,
  amount_cents: -450,
  merchant: "Stall",
  category_id: "food",
  notes: "lunch",
  tag_ids: ["trip"],
  new_account: { name: "Jar", balance_now_cents: 10_000 },
  today: TODAY,
};

const sentOnce = async (first: AddTransaction = ENTRY) => {
  const db = testD1();
  const store = d1Ledger(db);
  await db.batch([
    db.prepare(
      `INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled)
       VALUES ('food', 'Food', 'Food', 'expense', 0, '', 0), ('fun', 'Fun', 'Fun', 'expense', 0, '', 0)`,
    ),
    db.prepare("INSERT INTO tags (id, name) VALUES ('trip', 'Trip'), ('work', 'Work')"),
  ]);
  const send = (entry: AddTransaction) => store.run(addTransaction, entry);
  const answer = await send(first);
  expect(answer).toMatchObject({ ok: true });
  return { store, send, changeId: answer.ok ? answer.plan.changeId : null };
};

const { new_account: _, ...intoIt } = ENTRY;

describe("an entry sent again with the id of one already written", () => {
  it("is answered with the first change and writes nothing", async () => {
    const { store, send, changeId } = await sentOnce();
    expect(await send(ENTRY)).toMatchObject({ ok: true, plan: { changeId } });
    expect(await send(intoIt)).toMatchObject({ ok: true, plan: { changeId } });
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
    expect(await store.accounts()).toHaveLength(1);
  });

  it("is answered the same when it named no category, note or tag", async () => {
    const plain = { ...ENTRY, category_id: undefined, notes: undefined, tag_ids: undefined };
    const { category_id, notes, tag_ids, ...bare } = plain;
    const { send, changeId } = await sentOnce(bare);
    expect(await send(bare)).toMatchObject({ ok: true, plan: { changeId } });
  });

  it.each<[string, Partial<AddTransaction>]>([
    ["amount", { amount_cents: -900 }],
    ["date", { date: "2030-01-09" }],
    ["merchant", { merchant: "Kiosk" }],
    ["category", { category_id: "fun" }],
    ["note", { notes: "dinner" }],
    ["tags", { tag_ids: ["work"] }],
    ["new account name", { new_account: { name: "Tin", balance_now_cents: 10_000 } }],
    ["balance left", { new_account: { name: "Jar", balance_now_cents: 7_000 } }],
    ["kind", { new_account: { name: "Jar", balance_now_cents: 10_000, type: "other" } }],
  ])("is refused when the %s changed", async (_, change) => {
    const { store, send } = await sentOnce();
    expect(await send({ ...ENTRY, ...change })).toMatchObject({ ok: false });
    expect(await store.transactions({ limit: 10 })).toHaveLength(1);
  });

  it("is refused when the account changed", async () => {
    const { send } = await sentOnce();
    expect(await send({ ...intoIt, account_id: "hand:tin" })).toMatchObject({ ok: false });
  });
});
