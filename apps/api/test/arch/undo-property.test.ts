import {
  adoptHistory,
  applyBankChanges,
  type BankRow,
  backfillBankRows,
  type ChangeActor,
  decide,
  deleteItem,
  deleteTransactions,
  importStatement,
  linkAccount,
  linkTransactions,
  saveCategory,
  saveRule,
  saveTag,
  setPlan,
  setPreferences,
  syncAccounts,
  updateAccount,
  updateTransaction,
  updateTransactions,
} from "@finances/core";
import { describe, expect, it } from "vitest";
import { d1Ledger, type OverridableLedger } from "../../src/db/ledger.ts";
import {
  makeAccount,
  makeCategory,
  makeInsight,
  makeRule,
  makeStream,
  makeTransaction,
} from "../builders.ts";
import { dump } from "../changes/fixture.ts";
import { testD1 } from "../d1.ts";
import { type FakeChunk, fakeApply, SYNC_ACTOR } from "../sync/sync-command.ts";

type Rng = () => number;

const seeded = (seed: number): Rng => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T>(rng: Rng, items: T[]): T => items[int(rng, 0, items.length - 1)] as T;
const MERCHANTS = ["Corner Market", "Bus Line", "Gym", "Book Shop", "Cafe"];
const MONTHS = ["2030-01", "2030-02"];

const ids = async (db: D1Database, sql: string) =>
  (await db.prepare(sql).all<{ id: string }>()).results.map((r) => r.id);

const tx = (db: D1Database) => ids(db, "SELECT id FROM transactions");
const cats = (db: D1Database) => ids(db, "SELECT id FROM categories");

const syntheticLedger = async (rng: Rng, actor?: ChangeActor) => {
  const db = testD1();
  let n = 0;
  const ledger = d1Ledger(
    db,
    () => `2030-02-01T00:00:${String(n++ % 60).padStart(2, "0")}Z`,
    () => `id${n++}`,
    actor,
  );
  const categories = Array.from({ length: int(rng, 2, 5) }, (_, i) =>
    makeCategory({ id: `c${i}`, name: `Category ${i}` }),
  );
  await ledger.upsertAccounts([makeAccount(), makeAccount({ id: "a2", externalId: "x2" })]);
  await ledger.upsertCategories(categories);
  await ledger.upsertTransactions(
    Array.from({ length: int(rng, 4, 16) }, (_, i) =>
      makeTransaction({
        id: `t${i}`,
        accountId: pick(rng, ["a1", "a2"]),
        date: `2030-01-${String(int(rng, 1, 28)).padStart(2, "0")}`,
        amountCents: int(rng, -50_000, 50_000),
        merchant: pick(rng, MERCHANTS),
        categoryId: rng() < 0.2 ? null : pick(rng, categories).id,
      }),
    ),
  );
  await ledger.replaceRules("manual", [makeRule({ id: "r0", actions: { setCategoryId: "c0" } })]);
  await ledger.replaceRecurring("monarch", [makeStream({ id: "s0" })]);
  await ledger.saveInsights([makeInsight({ key: "i0" })]);
  await ledger.setBudgetLine("2030-01", "c0", 10_000);
  const tag = await ledger.createTag("Seeded");
  for (const id of await tx(db))
    if (rng() < 0.5) {
      await ledger.setOverride(id, { notes: `seeded ${id}`, reviewed: rng() < 0.5 });
      await ledger.setTransactionTags(id, [tag.id]);
    }
  await db.batch([db.prepare("DELETE FROM change_rows"), db.prepare("DELETE FROM change_batches")]);
  return { db, ledger };
};

const bankRow = (rng: Rng, id: string, over: Partial<BankRow> = {}): BankRow => ({
  id,
  account_id: "a1",
  date: `2030-01-${String(int(rng, 1, 28)).padStart(2, "0")}`,
  amount_cents: -int(rng, 100, 90_000),
  pending: false,
  merchant: pick(rng, MERCHANTS),
  raw_description: "BANK ROW",
  provider_category: null,
  category_confidence: null,
  logo_url: null,
  counterparty: null,
  pending_transaction_id: null,
  ...over,
});

const shuffled = async (db: D1Database, rng: Rng, sql = "SELECT id FROM transactions") =>
  (await ids(db, sql)).sort(() => rng() - 0.5);

type Write = (ledger: OverridableLedger, db: D1Database, rng: Rng) => Promise<unknown>;

const WRITES: Record<string, Write> = {
  recategorize: async (l, db, rng) =>
    l.run(updateTransaction, {
      id: pick(rng, await tx(db)),
      set: { categoryId: rng() < 0.2 ? null : pick(rng, await cats(db)) },
    }),
  editTransaction: async (l, db, rng) =>
    l.run(updateTransaction, {
      id: pick(rng, await tx(db)),
      set: { notes: `note ${int(rng, 1, 9)}`, reviewed: rng() < 0.5, countAsSpending: rng() < 0.5 },
    }),
  dismissInsight: (l) => l.dismissInsight("i0"),
  keepByStatement: async (l, db, rng) =>
    l.keepByStatement(pick(rng, await ids(db, "SELECT id FROM accounts"))),
  closeAccount: async (l, _, rng) => {
    const id = `plaid:gone${int(rng, 1, 3)}`;
    const account = {
      id,
      external_id: id,
      name: "Old Savings",
      official_name: null,
      institution: "Sample Bank",
      type: "cash",
      subtype: "savings",
      mask: null,
      balance_cents: int(rng, 0, 90_000),
    };
    await l.run(syncAccounts, { item_id: "item1", accounts: [account] });
    await l.run(syncAccounts, {
      item_id: "item1",
      accounts: [],
      unreported: [{ id, last_reported_on: "2030-01-01" }],
    });
    return l.closeAccount(id, "2030-02-01");
  },
  updateAccount: async (l, _, rng) =>
    l.updateAccount(pick(rng, ["a1", "a2"]), {
      userName: `Name ${int(rng, 1, 9)}`,
      hidden: rng() < 0.5,
    }),
  setBudgetLine: async (l, db, rng) =>
    l.setBudgetLine(pick(rng, MONTHS), pick(rng, await cats(db)), int(rng, 0, 90_000)),
  deleteBudgetLine: (l) => l.deleteBudgetLine("2030-01", "c0"),
  copyPreviousBudget: (l) => l.copyPreviousBudget("2030-02"),
  createCategory: (l, _, rng) =>
    l.createCategory({ ...makeCategory(), name: `New ${int(rng, 1, 99)}` }),
  updateCategory: async (l, db, rng) =>
    l.updateCategory(pick(rng, await cats(db)), {
      name: `Renamed ${int(rng, 1, 99)}`,
      rollover: rng() < 0.5,
    }),
  mergeCategory: async (l, db, rng) => {
    const [from, into] = (await cats(db)).sort(() => rng() - 0.5);
    return from && into ? l.mergeCategory(from, into) : null;
  },
  createRule: (l, db, rng) =>
    cats(db).then((c) =>
      l.createRule({
        criteria: { statementContains: "SHOP" },
        actions: { setCategoryId: pick(rng, c) },
      }),
    ),
  updateRule: (l) => l.updateRule("r0", { criteria: { statementContains: "BUS" } }),
  deleteRule: (l) => l.deleteRule("r0"),
  reorderRules: async (l, db) => l.reorderRules((await ids(db, "SELECT id FROM rules")).reverse()),
  applyRuleToExisting: async (l, _, rng) =>
    l.applyRuleToExisting(rng() < 0.5 ? "r0" : null, "2030-02-01"),
  restoreStates: async (l, db, rng) =>
    l.restoreStates([
      {
        id: pick(rng, await tx(db)),
        categoryId: null,
        merchant: "Restored",
        tagIds: [],
        countAsSpending: rng() < 0.5,
      },
    ]),
  setOverrides: async (l, db, rng) =>
    l.setOverrides((await tx(db)).filter(() => rng() < 0.5).concat("t0"), {
      categoryId: pick(rng, await cats(db)),
      notes: `bulk ${int(rng, 1, 9)}`,
    }),
  setRecurringDecision: (l, _, rng) =>
    l.setRecurringDecision("s0", pick(rng, ["confirmed", "rejected"])),
  confirmTransferPair: async (l, db, rng) => {
    const [a, b] = (await tx(db)).sort(() => rng() - 0.5);
    return a && b ? l.confirmTransferPair(a, b) : null;
  },
  createPaybackLink: async (l, db, rng) => {
    const [a, b] = (await tx(db)).sort(() => rng() - 0.5);
    return a && b ? l.createPaybackLink(a, b) : null;
  },
  deleteTransferPair: async (l, db, rng) => {
    const [a, b] = (await tx(db)).sort(() => rng() - 0.5);
    const pair = a && b ? await l.confirmTransferPair(a, b) : null;
    return pair ? l.deleteTransferPair(pair.id) : null;
  },
  deletePaybackLink: async (l, db, rng) => {
    const [a, b] = (await tx(db)).sort(() => rng() - 0.5);
    return a && b ? l.deletePaybackLink((await l.createPaybackLink(a, b)).id) : null;
  },
  updateTag: async (l, db, rng) => {
    const tags = await ids(db, "SELECT id FROM tags");
    return tags.length ? l.updateTag(pick(rng, tags), `Renamed ${int(rng, 1, 99)}`) : null;
  },
  deleteTag: async (l, db, rng) => {
    const tags = await ids(db, "SELECT id FROM tags");
    return tags.length ? l.deleteTag(pick(rng, tags)) : null;
  },
  updateSavedFilter: async (l) => {
    const view = await l.createSavedFilter({ name: "View", query: { text: "bus" } });
    return l.updateSavedFilter(view.id, { name: "Buses" });
  },
  deleteSavedFilter: async (l) =>
    l.deleteSavedFilter((await l.createSavedFilter({ name: "View", query: {} })).id),
  createTag: (l, _, rng) => l.createTag(`Tag ${int(rng, 1, 99)}`),
  tagTransaction: async (l, db, rng) => {
    const tag = await l.createTag(`Tag ${int(rng, 1, 99)}`);
    return l.setTransactionTags(pick(rng, await tx(db)), [tag.id]);
  },
  savedFilter: (l, _, rng) =>
    l.createSavedFilter({ name: `View ${int(rng, 1, 9)}`, query: { text: "cafe" } }),
  saveBudgetSettings: (l, _, rng) =>
    l.saveBudgetSettings({
      savingsTargetCents: int(rng, 0, 90_000),
      offCategoryIds: [],
      sinkingFunds: [],
    }),
  tagTransactions: async (l, db, rng) =>
    l.run(updateTransactions, {
      ids: (await tx(db)).filter(() => rng() < 0.5).concat("t0"),
      set: { categoryId: pick(rng, await cats(db)) },
      addTags: await ids(db, "SELECT id FROM tags"),
    }),
  deleteTransactions: async (l, db, rng) => {
    const picked = (await tx(db)).filter(() => rng() < 0.5).concat("t0");
    return l.run(deleteTransactions, {
      ids: picked,
      unlink: true,
      ...(await l.transactionLinks(picked)),
    });
  },
  moveTransactions: async (l, db, rng) =>
    l.run(updateTransactions, {
      ids: (await tx(db)).filter(() => rng() < 0.5).concat("t0"),
      set: {},
      account: pick(rng, ["a1", "a2"]),
    }),
  linkTransfer: async (l, db, rng) => {
    const [a, b] = (await tx(db)).sort(() => rng() - 0.5);
    return l.run(linkTransactions, {
      kind: "transfer",
      action: "link",
      out_id: a,
      in_id: b,
    });
  },
  saveRule: async (l, db, rng) =>
    l.run(saveRule, {
      id: `manual:r${int(rng, 1, 99)}`,
      create: true,
      criteria: { statementContains: "SHOP" },
      actions: { setCategoryId: pick(rng, await cats(db)) },
      position: 0,
      order: await ids(db, "SELECT id FROM rules ORDER BY position, id"),
      changes: [
        { id: pick(rng, await tx(db)), categoryId: pick(rng, await cats(db)), merchant: "Shop" },
      ],
    }),
  setPlan: async (l, db, rng) =>
    l.run(setPlan, {
      month: pick(rng, MONTHS),
      lines: [{ category: pick(rng, await cats(db)), planned_cents: rng() < 0.3 ? null : 5_000 }],
      savings_target_cents: int(rng, 0, 90_000),
    }),
  saveCategory: async (l, db, rng) =>
    l.run(saveCategory, {
      id: pick(rng, await cats(db)),
      create: false,
      name: `Renamed ${int(rng, 1, 99)}`,
      kind: pick(rng, ["income", "expense"]),
    }),
  saveTag: (l, _, rng) =>
    l.run(saveTag, {
      id: `manual:tag${int(rng, 1, 99)}`,
      create: true,
      name: `Tag ${int(rng, 1, 99)}`,
    }),
  updateAccountCommand: (l, _, rng) =>
    l.run(updateAccount, {
      account: pick(rng, ["a1", "a2"]),
      name: `Name ${int(rng, 1, 9)}`,
      hidden: true,
    }),
  decide: (l, _, rng) =>
    l.run(decide, {
      recurring: { stream_key: "gym|", decision: pick(rng, ["confirmed", "rejected"]) },
      insight: { key: "i0" },
    }),
  deleteItemTag: async (l, db) => {
    const [tag] = await ids(db, "SELECT id FROM tags");
    const tagged = await ids(db, "SELECT transaction_id AS id FROM transaction_tags");
    return l.run(deleteItem, { kind: "tag", id: tag, tagged });
  },
  setPreferences: (l, _, rng) => l.run(setPreferences, { values: { showCents: rng() < 0.5 } }),
  importStatement: (l, _, rng) =>
    l.run(importStatement, {
      account: "a1",
      start: "2030-01-01",
      end: "2030-01-31",
      opening_cents: 0,
      closing_cents: -2_500,
      rows: [
        { date: "2030-01-03", amount_cents: -1_000, description: "Cafe" },
        { date: "2030-01-04", amount_cents: -1_500, description: "Book Shop" },
      ],
      import_id: `import:${int(rng, 1, 99)}`,
      existing: [],
      removed: [],
      newest_statement_end: null,
      typed_balance_date: null,
    }),
  syncAccounts: (l, _, rng) => {
    const n = int(rng, 1, 9);
    return l.run(syncAccounts, {
      item_id: "item1",
      accounts: [
        {
          id: `plaid:p${n}`,
          external_id: `p${n}`,
          name: "Rewards Card",
          official_name: null,
          institution: "Sample Bank",
          type: "credit",
          subtype: "credit card",
          mask: "4821",
          balance_cents: -int(rng, 1, 90_000),
        },
        {
          id: "a2",
          external_id: "x2",
          name: `Renamed ${int(rng, 1, 9)}`,
          official_name: null,
          institution: "Sample Bank",
          type: "cash",
          subtype: "checking",
          mask: null,
          balance_cents: 100_000,
        },
      ],
    });
  },
  linkAccount: (l, _, rng) =>
    l.run(linkAccount, {
      plaid_account: pick(rng, ["a1", "a2"]),
      item_id: "item1",
      monarch_account: rng() < 0.5 ? "a2" : null,
    }),
  applyBankChanges: async (l, db, rng) => {
    const [modified, pending, ...rest] = await shuffled(db, rng);
    return l.run(applyBankChanges, {
      item_id: "item1",
      rows: [
        bankRow(rng, "bank:new"),
        bankRow(rng, modified as string, { amount_cents: -int(rng, 1, 999) }),
        bankRow(rng, "bank:posted", { pending_transaction_id: pending as string }),
      ],
      removed: [pending as string, ...rest.filter(() => rng() < 0.3)],
      pair_ids: await ids(db, "SELECT id FROM transfer_pairs"),
      link_ids: await ids(db, "SELECT id FROM payback_links"),
    });
  },
  backfillBankRows: async (l, db, rng) =>
    l.run(backfillBankRows, {
      item_id: "item1",
      rows: (await shuffled(db, rng)).map((id) => ({
        id,
        date: `2030-01-${String(int(rng, 1, 28)).padStart(2, "0")}`,
      })),
    }),
  adoptHistory: async (l, db, rng) => {
    const [matched, ...rest] = await shuffled(
      db,
      rng,
      "SELECT id FROM transactions WHERE account_id = 'a1'",
    );
    const plaidRows = [bankRow(rng, "bank:p1", { account_id: "a2" })];
    const unmatched = [bankRow(rng, "bank:p2", { account_id: "a2" })];
    return l.run(adoptHistory, {
      plaid_account: "a2",
      monarch_account: "a1",
      balance_dates: [],
      plaid_rows: [...plaidRows, ...unmatched],
      pairs: matched ? [{ plaid_id: "bank:p1", monarch_id: matched }] : [],
      unmatched_monarch: rest.filter((_, i) => i % 2 === 0),
      moved_monarch: rest.filter((_, i) => i % 2 === 1),
      unmatched_plaid: ["bank:p2"],
      pair_ids: await ids(db, "SELECT id FROM transfer_pairs"),
      link_ids: await ids(db, "SELECT id FROM payback_links"),
    });
  },
  savePreferences: (l, _, rng) =>
    l.savePreferences({
      showCents: rng() < 0.5,
      spendingChart: pick(rng, ["flexible", "difference"]),
    }),
};

const SESSION_WRITES = [
  "recategorize",
  "editTransaction",
  "setOverrides",
  "setBudgetLine",
  "createRule",
  "updateCategory",
  "applyRuleToExisting",
];

const batchIds = async (ledger: OverridableLedger) =>
  (await ledger.changes(null, 200)).batches.map((b) => b.id).reverse();

const record = async (ledger: OverridableLedger, write: () => Promise<unknown>) => {
  const before = new Set(await batchIds(ledger));
  await write();
  return (await batchIds(ledger)).filter((id) => !before.has(id));
};

const undoNewestFirst = async (ledger: OverridableLedger, batches: string[]) => {
  for (const id of [...batches].reverse()) {
    const outcome = await ledger.undoChange(id, false);
    expect(outcome.kind, `undo of ${id}`).toBe("done");
  }
};

const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);

describe("undo is proven on synthetic ledgers", () => {
  it.each(Object.keys(WRITES))("%s undoes back to the start", async (name) => {
    for (const seed of SEEDS.slice(0, 4)) {
      const rng = seeded(seed);
      const { db, ledger } = await syntheticLedger(rng);
      const start = await dump(db);
      let outcome: unknown;
      const batches = await record(ledger, async () => {
        outcome = await (WRITES[name] as Write)(ledger, db, rng);
      });
      expect(outcome, `${name} seed ${seed}`).not.toMatchObject({ ok: false });
      await undoNewestFirst(ledger, batches);
      expect(await dump(db), `${name} seed ${seed}`).toEqual(start);
    }
  });

  it.each(SEEDS)(
    "a random run of writes undone newest first returns to the start (seed %i)",
    async (seed) => {
      const rng = seeded(seed);
      const { db, ledger } = await syntheticLedger(rng);
      const start = await dump(db);
      const batches: string[] = [];
      for (let i = 0; i < 8; i += 1) {
        const name = pick(rng, Object.keys(WRITES));
        batches.push(...(await record(ledger, () => (WRITES[name] as Write)(ledger, db, rng))));
      }
      await undoNewestFirst(ledger, batches);
      expect(await dump(db)).toEqual(start);
    },
  );

  it.each(SEEDS.slice(0, 6))(
    "an agent session of calls undone together returns to the start (seed %i)",
    async (seed) => {
      const rng = seeded(seed);
      const { db, ledger } = await syntheticLedger(rng);
      const start = await dump(db);
      const agent: ChangeActor = {
        kind: "agent",
        clientId: "cli",
        name: "Agent",
        connectionId: "c",
      };
      let tick = 0;
      const clock = () => `2030-02-01T00:${String(tick++ % 60).padStart(2, "0")}:00Z`;
      for (let i = 0; i < 5; i += 1) {
        const name = pick(rng, SESSION_WRITES);
        const call = d1Ledger(db, clock, () => `call${tick++}`, agent, {
          tool: name,
          summary: name,
        });
        await (WRITES[name] as Write)(call, db, rng);
      }
      const page = await ledger.changes(null, 50);
      expect(new Set(page.batches.map((b) => b.sessionId)).size).toBe(1);
      expect(page.batches.every((b) => b.actor.kind === "agent")).toBe(true);
      const outcome = await ledger.undoSession(page.batches[0]?.sessionId ?? "");
      expect(outcome).toMatchObject({ kind: "done", skipped: [] });
      expect(await dump(db)).toEqual(start);
    },
  );

  it.each(SEEDS.slice(0, 6))(
    "an undone session skips and reports what the user edited since (seed %i)",
    async (seed) => {
      const rng = seeded(seed);
      const { db, ledger } = await syntheticLedger(rng);
      const agent: ChangeActor = {
        kind: "agent",
        clientId: "cli",
        name: "Agent",
        connectionId: "c",
      };
      const call = (tool: string) =>
        d1Ledger(
          db,
          () => "2030-02-01T00:00:00Z",
          () => crypto.randomUUID(),
          agent,
          {
            tool,
            summary: tool,
            sessionId: "session",
          },
        );
      const ids = await tx(db);
      await call("update_transactions").setOverrides(ids, { notes: "agent" });
      const kept = pick(rng, ids);
      await ledger.setOverride(kept, { notes: "mine" });
      const outcome = await ledger.undoSession("session");
      if (outcome.kind !== "done") throw new Error(outcome.kind);
      expect(new Set(outcome.skipped.map((r) => r.entityId))).toEqual(new Set([kept]));
      const notes = await db
        .prepare(
          "SELECT transaction_id, notes FROM transaction_overrides WHERE notes = 'agent' OR notes = 'mine'",
        )
        .all<{ transaction_id: string; notes: string }>();
      expect(notes.results).toEqual([{ transaction_id: kept, notes: "mine" }]);
    },
  );
});

describe("a sync run is one undoable session", () => {
  it.each(SEEDS.slice(0, 6))(
    "chunks, closes, links and categorizes, then undoes to the start (seed %i)",
    async (seed) => {
      const rng = seeded(seed);
      const { db, ledger } = await syntheticLedger(rng);
      const start = await dump(db);
      const existing = await tx(db);
      const fresh = Array.from({ length: int(rng, 3, 9) }, (_, i) => ({
        id: `n${i}`,
        amount: -int(rng, 100, 90_000),
      }));
      const chunks: FakeChunk[] = [
        {
          rows: [...fresh.slice(0, 2), { id: pick(rng, existing), amount: int(rng, 1, 9_000) }],
          remove: existing.filter(() => rng() < 0.3),
        },
        {
          rows: fresh.slice(2),
          closeAccount: "a1",
          link: { plaidAccountId: `p${seed}`, monarchAccountId: "a1" },
        },
      ];
      for (const chunk of chunks)
        await ledger.run(fakeApply, chunk, { actor: SYNC_ACTOR, sessionId: "run" });
      await ledger.applyRuleToExisting(null, "2030-02-01", { sessionId: "run" });
      expect(await dump(db)).not.toEqual(start);
      const outcome = await ledger.undoSession("run", { allowSync: true });
      expect(outcome).toMatchObject({ kind: "done", skipped: [] });
      expect(await dump(db)).toEqual(start);
    },
  );
});
