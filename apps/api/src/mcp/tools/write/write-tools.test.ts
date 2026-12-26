import { describe, expect, it } from "vitest";
import { makeTransaction } from "../../../../test/builders.ts";
import {
  READ_ONLY,
  SOME,
  type WriteFixture,
  writeFixture,
} from "../../../../test/mcp/write-fixture.ts";
import { type Outcome, TOOL_ORDER, type WriteResult } from "../../contract.ts";
import { WRITE_TOOLS } from "./index.ts";

type Case = {
  args: (f: WriteFixture) => Promise<Record<string, unknown>> | Record<string, unknown>;
  outside?: (f: WriteFixture) => Promise<Record<string, unknown>> | Record<string, unknown>;
};

const STATEMENT = {
  account: "Cash Box",
  start: "2030-01-01",
  end: "2030-01-31",
  opening_cents: 10_000,
  closing_cents: 5_000,
  rows: [
    { date: "2030-01-05", amount_cents: -2_000, description: "Cafe Downtown" },
    { date: "2030-01-20", amount_cents: -3_000, description: "Book Shop" },
  ],
};

const CASES: Record<string, Case> = {
  start_run: { args: () => ({ run_id: "close-2030-01", name: "Close" }) },
  update_transactions: {
    args: () => ({
      ids: ["t1", "t2"],
      set: { category: "Household", notes: "split", add_tags: ["Trip"] },
    }),
    outside: () => ({ ids: ["t1", "t3"], set: { reviewed: true } }),
  },
  split_transaction: {
    args: () => ({
      id: "t1",
      lines: [{ category: "Household", amount_cents: -1 }, { category: null }],
    }),
    outside: () => ({
      id: "t3",
      lines: [{ category: "c2", amount_cents: -1 }, { category: null }],
    }),
  },
  link_transactions: {
    args: () => ({ kind: "payback", action: "link", charge_id: "t6", payback_id: "t4" }),
    outside: () => ({ kind: "transfer", action: "link", out_id: "t1", in_id: "t5" }),
  },
  delete_transactions: {
    args: () => ({ ids: ["t1", "t2", "t6"] }),
  },
  save_rule: {
    args: () => ({
      criteria: { merchant: { op: "contains", value: "Corner" } },
      actions: { setCategoryId: "Household" },
      position: 0,
    }),
    outside: () => ({
      criteria: { accountIds: ["a2"] },
      actions: { setCategoryId: "c2" },
    }),
  },
  reorder_rules: {
    args: async (f) => {
      const added = await f.ledger.createRule({
        criteria: { merchant: { op: "contains", value: "Bus" } },
        actions: { setCategoryId: "c2" },
      });
      return { order: [added.id, "r0"] };
    },
  },
  apply_rules: { args: () => ({ rule: "r0" }) },
  set_plan: {
    args: () => ({
      month: "2030-01",
      lines: [
        { category: "Groceries", planned_cents: 40_000 },
        { category: "c2", planned_cents: 5_000 },
      ],
      savings_target_cents: 50_000,
      sinking_funds: [{ category: "Household", target_cents: 60_000, due_date: "2030-12-01" }],
      off_category_ids: ["c2"],
    }),
  },
  save_category: {
    args: () => ({
      name: "Pets",
      group: "Life",
      kind: "expense",
      variability: "fixed",
      rollover: true,
      emoji: "p",
    }),
  },
  merge_categories: { args: () => ({ from: "Household", into: "Groceries" }) },
  save_tag: { args: () => ({ name: "Holiday" }) },
  save_saved_filter: {
    args: () => ({
      name: "Big spends",
      query: { category: ["Groceries"], tag: ["Trip"], min_cents: 5_000, direction: "out" },
    }),
  },
  add_transaction: {
    args: () => ({ new_account: "Cash", merchant: "Stall", amount_cents: -450 }),
  },
  create_account: { args: () => ({ name: "Wallet", type: "cash", balance_cents: 500 }) },
  set_balance: {
    args: async (f) => {
      await f.call("create_account", { name: "Tin", type: "cash", balance_cents: 0 });
      await f.call("set_balance", { account: "Tin", balance_cents: 100 });
      return { account: "Tin", balance_cents: 900 };
    },
  },
  delete_account: {
    args: async (f) => {
      await f.call("create_account", { name: "Old", type: "cash", balance_cents: 0 });
      return { account: "Old" };
    },
  },
  update_account: {
    args: () => ({ account: "a1", name: "Bills", hidden: true }),
    outside: () => ({ account: "Card", hidden: true }),
  },
  decide: {
    args: () => ({
      recurring: { stream_key: "gym|", decision: "rejected" },
      insight: { key: "i0" },
    }),
  },
  set_bill: {
    args: () => ({ transaction_id: "t6", is_bill: true }),
  },
  save_schedule_entry: {
    args: () => ({ entries: [scheduled("a1", "Household")] }),
    outside: () => ({ entries: [scheduled("a2", "c2")] }),
  },
  decide_schedule_entry: {
    args: async (f) => ({ decisions: [{ id: await listed(f, "a1"), decision: "dismiss" }] }),
    outside: async (f) => ({ decisions: [{ id: await listed(f, "a2"), decision: "dismiss" }] }),
  },
  delete_schedule_entry: {
    args: async (f) => ({ ids: [await listed(f, "a1")] }),
    outside: async (f) => ({ ids: [await listed(f, "a2")] }),
  },
  import_statement: {
    args: () => STATEMENT,
    outside: () => ({
      ...STATEMENT,
      account: "a4",
      rows: STATEMENT.rows.slice(1),
      opening_cents: 8_000,
    }),
  },
  delete_item: { args: (f) => ({ kind: "tag", id: f.tagId }) },
  undo_change: {
    args: async (f) => {
      const done = await f.call("update_transactions", { ids: ["t1"], set: { notes: "x" } });
      return { change_id: done.ok ? done.value.change_id : "" };
    },
    outside: async (f) => {
      const done = await f.call("update_transactions", { ids: ["t3"], set: { notes: "x" } });
      return { change_id: done.ok ? done.value.change_id : "" };
    },
  },
  merge_transactions: {
    args: async (f) => {
      await twins(f, "a3");
      return { pairs: [{ keep_id: "k1", remove_id: "r1" }] };
    },
    outside: async (f) => {
      await twins(f, "a2");
      return { pairs: [{ keep_id: "k1", remove_id: "r1" }] };
    },
  },
  set_preferences: { args: () => ({ values: { showCents: true, spendingChart: "difference" } }) },
};

const scheduled = (account: string, category: string) => ({
  kind: "bill",
  name: "City Power",
  amount_cents: -9_000,
  account_id: account,
  category_id: category,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-01-05",
});

/** An entry already on the list, in the given account. */
const listed = async (f: WriteFixture, account: string) => {
  await f.call("save_schedule_entry", { entries: [scheduled(account, "c2")] });
  const [found] = await f.ledger.scheduleEntries();
  return found?.id ?? "";
};

const PREVIEW_SUMMARIZES = new Set(["merge_categories"]);

const twins = async (f: WriteFixture, removedAccount: string) => {
  await f.ledger.upsertTransactions([
    makeTransaction({ id: "k1", date: "2030-01-20", merchant: "Cafe", amountCents: -1_500 }),
    makeTransaction({
      id: "r1",
      date: "2030-01-21",
      merchant: "CAFE 12",
      amountCents: -1_500,
      accountId: removedAccount,
    }),
  ]);
  await f.ledger.setOverride("r1", { categoryId: "c2", notes: "from monarch" });
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const wrongShapes = (args: Record<string, unknown>) =>
  Object.entries(args).flatMap(([key, value]) => [
    { ...args, [key]: { wrong_key: 1 } },
    ...(isObject(value)
      ? Object.entries(value).map(([inner, v]) => ({
          ...args,
          [key]: { ...value, [inner]: isObject(v) ? "wrong" : { wrong_key: 1 } },
        }))
      : []),
  ]);

const ok = (outcome: Outcome<WriteResult>): WriteResult => {
  if (!outcome.ok) throw new Error(`${outcome.error.code}: ${outcome.error.message}`);
  return outcome.value;
};

const fresh = (rows: unknown[] = []) =>
  rows
    .map((r) =>
      JSON.stringify(r)
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "new")
        .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, "now"),
    )
    .sort();

const plain = (rows: WriteResult["rows"]) => fresh(rows.map(({ label: _, ...r }) => r));

type Logged = { change_id: string; rows_count: number; rows: WriteResult["rows"] };

const logged = async (f: WriteFixture, id: string | null) => {
  const listed = await f.call("list_changes", { response_format: "detailed" });
  if (!listed.ok) throw new Error(listed.error.message);
  return (listed.value as unknown as { rows: Logged[] }).rows.find((b) => b.change_id === id);
};

it("set_bill finds no charge outside the grant", async () => {
  const f = await writeFixture();
  const outcome = await f.call("set_bill", { transaction_id: "t3", is_bill: true }, SOME);
  expect(outcome).toMatchObject({ ok: false, error: { code: "not_found" } });
});

describe("write tools", () => {
  it("covers every write tool, in the contract order", () => {
    expect(WRITE_TOOLS.map((t) => t.name)).toEqual(
      TOOL_ORDER.filter((name) => name in CASES || name === "merge_accounts"),
    );
    expect([...Object.keys(CASES), "merge_accounts"].sort()).toEqual(
      WRITE_TOOLS.map((t) => t.name).sort(),
    );
    expect(WRITE_TOOLS.filter((t) => t.annotations.destructiveHint).map((t) => t.name)).toEqual([
      "delete_transactions",
      "delete_schedule_entry",
      "delete_item",
      "merge_transactions",
      "merge_accounts",
    ]);
  });

  it("previews user-facing fields per transaction, labelled, and counts transactions", async () => {
    const f = await writeFixture();
    const real = ok(
      await f.call("update_transactions", {
        ids: ["t1"],
        set: { category: "Household", reviewed: true },
      }),
    );
    expect(real.rows.map((r) => [r.field, r.label])).toEqual([
      ["category_id", "Corner Market"],
      ["reviewed", "Corner Market"],
    ]);
    expect(real.rows_changed).toBe(1);
    expect(real.summary).toBe("Changed 1 transaction");
    const tagged = ok(
      await f.call("update_transactions", {
        ids: ["t1", "t2"],
        set: { notes: "x", add_tags: ["Trip"] },
      }),
    );
    expect(tagged.rows_changed).toBe(2);
    expect((await logged(f, tagged.change_id))?.rows_count).toBe(2);
  });

  const WRITES_NO_CHANGE = new Set(["start_run"]);

  it("lets start_run through an account-limited grant and creates one run", async () => {
    const f = await writeFixture();
    ok(await f.call("start_run", { run_id: "r1", name: "R" }, SOME));
    expect(await f.batches()).toHaveLength(0);
  });

  describe.each(Object.entries(CASES))("%s", (name, c) => {
    it("answers invalid_input for any wrong-shaped argument", async () => {
      const f = await writeFixture();
      const args = await c.args(f);
      for (const variant of wrongShapes(args)) {
        const outcome = await f.call(name, variant);
        expect(outcome, JSON.stringify(variant)).toMatchObject({
          ok: false,
          error: { code: "invalid_input" },
        });
      }
    });

    it.skipIf(WRITES_NO_CHANGE.has(name))(
      "previews in a dry run exactly the rows it logs",
      async () => {
        const f = await writeFixture();
        const args = await c.args(f);
        const before = (await f.batches()).length;
        const dry = ok(await f.call(name, { ...args, dry_run: true }));
        expect(dry.change_id).toBeNull();
        expect((await f.batches()).length).toBe(before);
        const real = ok(await f.call(name, args));
        expect(real.rows_changed).toBeGreaterThan(0);
        expect(real.rows_changed).toBe(dry.rows_changed);
        expect(plain(real.rows)).toEqual(plain(dry.rows));
        const log = await logged(f, real.change_id);
        if (PREVIEW_SUMMARIZES.has(name)) return;
        expect(plain(log?.rows ?? [])).toEqual(plain(dry.rows));
        if (name !== "merge_transactions") expect(log?.rows_count).toBe(real.rows_changed);
      },
    );

    it.skipIf(WRITES_NO_CHANGE.has(name))(
      "undoes back to the start, and undoing the undo reapplies it",
      async () => {
        const f = await writeFixture();
        const args = await c.args(f);
        const start = await f.dump();
        const done = ok(await f.call(name, args));
        const after = await f.dump();
        expect(after).not.toEqual(start);
        const undo = ok(await f.call("undo_change", { change_id: done.change_id }));
        expect(await f.dump()).toEqual(start);
        ok(await f.call("undo_change", { change_id: undo.change_id }));
        expect(await f.dump()).toEqual(after);
      },
    );

    it("refuses a read-only grant and writes nothing", async () => {
      const f = await writeFixture();
      const args = await c.args(f);
      const start = await f.dump();
      const outcome = await f.call(name, args, READ_ONLY);
      expect(outcome).toMatchObject({ ok: false, error: { code: "insufficient_scope" } });
      expect(await f.dump()).toEqual(start);
    });

    it.runIf(name !== "undo_change" && !WRITES_NO_CHANGE.has(name))(
      "refuses a stale expected value and accepts the previewed one",
      async () => {
        const f = await writeFixture();
        const args = await c.args(f);
        const dry = ok(await f.call(name, { ...args, dry_run: true }));
        const first = dry.rows.find((r) => r.before !== null);
        if (!first) return;
        const wrong = { [first.entity_id]: { [first.field]: "something else" } };
        expect(await f.call(name, { ...args, expected: wrong })).toMatchObject({
          ok: false,
          error: { code: "stale" },
        });
        const right = { [first.entity_id]: { [first.field]: first.before } };
        expect((await f.call(name, { ...args, expected: right })).ok).toBe(true);
      },
    );

    it.runIf(c.outside)("refuses an account outside the grant", async () => {
      const f = await writeFixture();
      const args = await (c.outside as NonNullable<Case["outside"]>)(f);
      const start = await f.dump();
      const outcome = await f.call(name, args, SOME);
      const unseen = [
        "undo_change",
        "save_rule",
        "update_account",
        "save_schedule_entry",
        "import_statement",
        "update_transactions",
        "split_transaction",
        "link_transactions",
        "decide_schedule_entry",
        "delete_schedule_entry",
        "merge_transactions",
      ];
      const code = unseen.includes(name) ? "not_found" : "account_not_allowed";
      expect(outcome).toMatchObject({ ok: false, error: { code } });
      expect(await f.dump()).toEqual(start);
      expect((await f.call(name, args)).ok).toBe(true);
    });
  });
});
