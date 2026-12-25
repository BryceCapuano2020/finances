import { describe, expect, it } from "vitest";
import "../../test/cloudflare-workers.ts";
import {
  makeAccount,
  makeCategory,
  makeInsight,
  makeRule,
  makeStream,
  makeTransaction,
} from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { testContext } from "../../test/mcp.ts";
import { d1Ledger } from "../db/ledger.ts";
import { limitStore } from "./limits.ts";
import { TOOLS } from "./registry.ts";
import { runTool } from "./run.ts";

const NOW = new Date("2030-02-01T12:00:00Z");
const GRANT = ["a1", "a3"];
const HIDDEN = /zzyx|7131317|71,313\.17|71313\.17|9191919|91,919\.19|91919\.19/i;
const H1 = "zzyx-a2";
const H2 = "zzyx-a4";

const entry = (name: string, account_id: string, amount_cents: number) => ({
  kind: "bill",
  name,
  account_id,
  amount_cents,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-02-05",
});

const household = async () => {
  const db = testD1();
  let n = 0;
  const ledger = d1Ledger(
    db,
    () => NOW.toISOString(),
    () => `id${n++}`,
  );
  const account = (id: string, name: string, source: "plaid" | "manual") =>
    makeAccount({ id, externalId: id, name, source });
  await ledger.upsertAccounts([
    account("a1", "Checking", "plaid"),
    account("a3", "Cash Box", "manual"),
    account(H1, "Zzyx Vault", "plaid"),
    account(H2, "Zzyx Reserve", "manual"),
  ]);
  await ledger.upsertCategories([makeCategory(), makeCategory({ id: "c2", name: "Household" })]);
  const row = (id: string, accountId: string, amountCents: number, more = {}) =>
    makeTransaction({
      id,
      accountId,
      amountCents,
      date: "2030-01-10",
      categoryId: "c1",
      merchant: accountId.startsWith("zzyx") ? "Zzyx Club" : "Market",
      rawDescription: accountId.startsWith("zzyx") ? "ZZYX CLUB" : "MARKET",
      ...more,
    });
  await ledger.upsertTransactions([
    row("t1", "a1", -1_000),
    row("t2", "a1", -2_000),
    row("t3", "a3", 2_000),
    row("t4", "a3", 900),
    row("t5", "a1", -900),
    row("t6", "a1", -5_000),
    row("t7", "a1", -1_000),
    row("t8", "a1", -700),
    row("t9", "a1", -700),
    row("t10", "a1", -3_300),
    row("t11", "a3", 3_300),
    row("zzyx-t1", H1, -7_131_317),
    row("zzyx-t2", H2, 7_131_317),
    row("zzyx-t3", H1, -900),
    row("zzyx-t4", H2, 900),
    row("zzyx-t5", H2, 9_191_919),
    row("zzyx-t6", H1, -1_000),
  ]);
  await ledger.createPaybackLink("zzyx-t3", "t4");
  await ledger.createPaybackLink("t6", "zzyx-t4");
  await ledger.confirmTransferPair("zzyx-t1", "zzyx-t2");
  await ledger.confirmTransferPair("t7", "zzyx-t5");
  const onHidden = { setCategoryId: "c2" };
  await ledger.replaceRules("manual", [
    makeRule({
      id: "r-hidden",
      criteria: { merchant: { op: "contains", value: "Zzyx Club" }, accountIds: [H1] },
      actions: onHidden,
    }),
    makeRule({
      id: "r-mixed",
      criteria: { merchant: { op: "contains", value: "Market" }, accountIds: ["a1", H1] },
      actions: onHidden,
    }),
  ]);
  await ledger.saveInsights([
    makeInsight({ key: "zzyx-note", title: "Zzyx Vault holds 71,313.17", subjectIds: [H1] }),
  ]);
  await ledger.replaceRecurring("detected", [
    makeStream({ id: "market|a1", accountId: "a1", merchant: "Market" }),
    makeStream({ id: `zzyx club|${H1}`, accountId: H1, merchant: "Zzyx Club" }),
  ]);
  await ledger.setBudgetLine("2030-02", "c1", 10_000);
  const tag = await ledger.createTag("Trip");
  await ledger.setTransactionTags("zzyx-t1", [tag.id]);
  await ledger.setTransactionTags("t1", [tag.id]);
  await db.batch([db.prepare("DELETE FROM change_rows"), db.prepare("DELETE FROM change_batches")]);

  const call = async (name: string, args: unknown, accountIds: "all" | string[] = GRANT) => {
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    const { ctx, context } = testContext({ db, now: NOW, tool: name, accountIds });
    const limits = limitStore(db, ctx.connection.id, NOW, "UTC", () => `h${n++}`);
    return (await runTool(tool, args as Record<string, unknown>, context, limits)) as any;
  };
  const own = async (name: string, args: object) => {
    const out = await call(name, { ...args, dry_run: false }, "all");
    if (!out.ok) throw new Error(`setup ${name} ${JSON.stringify(out)}`);
    return out;
  };

  await own("save_saved_filter", {
    name: "Zzyx view",
    query: { account: [H2], text: "zzyx" },
  });
  await own("save_saved_filter", {
    name: "Both",
    query: { account: ["a1", H1] },
  });
  await own("save_schedule_entry", { entries: [entry("Gym", "a1", -3_000)] });
  await own("update_transactions", { ids: ["t8"], set: { notes: "mine" } });
  await own("save_schedule_entry", { entries: [entry("Zzyx dues", H1, -7_131_317)] });
  const onHiddenRow = await own("update_transactions", {
    ids: ["zzyx-t6"],
    set: { notes: "zzyx" },
  });
  await own("update_transactions", {
    ids: ["t2", "zzyx-t6"],
    set: { reviewed: true },
  });
  await own("save_tag", { name: "Errand" });
  await own("update_transactions", { ids: ["zzyx-t6"], set: { add_tags: ["Errand"] } });
  await own("save_rule", {
    criteria: { merchant: { op: "contains", value: "Club" }, account_ids: [H1] },
    actions: { set_category_id: "c2" },
    apply_to_existing: false,
  });
  await own("decide", { recurring: { stream_key: `zzyx club|${H1}`, decision: "confirmed" } });
  await own("decide", { insight: { key: "zzyx-note" } });
  await call("get_plan", {}, "all");
  const changes = (await ledger.changes(null, 200)).batches.map((b) => b.id);

  const hiddenRows = async () => {
    const tables = (
      await db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'change%' AND name NOT LIKE 'mcp%' AND name NOT LIKE 'sqlite%'",
        )
        .all<{ name: string }>()
    ).results;
    const out: string[] = [];
    for (const { name } of tables)
      for (const r of (await db.prepare(`SELECT * FROM "${name}"`).all<object>()).results) {
        const { updated_at: _, ...kept } = r as Record<string, unknown>;
        const text = `${name} ${JSON.stringify(kept)}`;
        if (/zzyx/i.test(text)) out.push(text);
      }
    return out.sort();
  };
  const filters = await ledger.savedFilters();
  const filterId = (name: string) => filters.find((f) => f.name === name)?.id ?? "";
  return {
    call,
    hiddenRows,
    changes,
    tagId: tag.id,
    hiddenFilter: filterId("Zzyx view"),
    hiddenChange: onHiddenRow.value.change_id as string,
    hiddenBill: (await ledger.scheduleEntries()).find((e) => e.name === "Zzyx dues")?.id ?? "",
    mixedFilter: filterId("Both"),
  };
};

type World = Awaited<ReturnType<typeof household>>;

const MUST_WRITE = [
  "start_run",
  "update_transactions",
  "split_transaction",
  "link_transactions",
  "delete_transactions",
  "merge_transactions",
  "save_rule",
  "apply_rules",
  "set_plan",
  "save_category",
  "save_tag",
  "save_saved_filter",
  "update_account",
  "decide",
  "set_bill",
  "save_schedule_entry",
  "import_statement",
  "undo_change",
  "set_preferences",
];

const window = { from: "2029-01-01", to: "2030-12-31" };
const csv = (account: string) => ({
  account,
  start: "2030-01-01",
  end: "2030-01-31",
  opening_cents: 0,
  closing_cents: -100,
  rows: [{ date: "2030-01-09", amount_cents: -100, description: "Kiosk" }],
});
const match = (name: string) => ({ merchant: { op: "contains", value: name } });
const recat = { set_category_id: "c2" };

const CASES: Record<string, (w: World) => object[]> = {
  get_overview: () => [{}, { response_format: "detailed" }],
  list_accounts: () => [{}, { include_hidden: true, response_format: "detailed" }],
  get_reference: () => [
    { preview_rule: { id: "r-hidden", criteria: match("a"), actions: recat } },
    {},
    { response_format: "detailed" },
    { preview_rule: { criteria: match("a"), actions: recat } },
    { preview_rule: { criteria: { account_ids: [H1] }, actions: recat } },
  ],
  search_transactions: () => [
    { response_format: "detailed", limit: 200 },
    { account: [H1] },
    { account: ["Zzyx Vault"] },
    { account: ["Zzy"] },
    { ids: ["zzyx-t1", "t6"] },
    { text: "a", ...window },
    { tag: ["Trip"] },
  ],
  find_duplicates: () => [
    { account: "a1" },
    { account: "a1", other_account: "a3" },
    { account: H1 },
    { account: "a1", other_account: H2 },
    { account: "Zzy" },
  ],
  get_spending: () => [
    { from: "2030-01-10", to: "2030-01-10" },
    { from: "2030-01-01", to: "2030-12-31" },
    { month: "2030-01" },
    { month: "2030-01", category: "c1" },
    { year: 2030, month: "2030-01" },
    { merchant: "Market" },
    { pace: "year" },
    { compare: "month", month: "2030-01" },
    window,
    { category: "nothing" },
  ],
  get_cash_flow: () => [{ from_month: "2029-01", to_month: "2030-02" }],
  get_net_worth: () => [{}, { account: "a1" }, { account: H1 }],
  get_recurring: () => [{}, { include_dismissed: true, response_format: "detailed" }],
  get_schedule: () => [{}, { state: "all" }, window],
  get_investments: () => [{}, { series: true }, { series: true, interval: "day", ...window }],
  get_holdings: () => [{}, window, { account: "a1" }, { account: H1 }],
  get_plan: () => [
    { month: "2030-01", response_format: "detailed" },
    { month: "2030-02", response_format: "detailed" },
  ],
  get_review_queue: () => [{}, { month: "2030-01" }],
  get_paybacks: () => [{}, { month: "2030-01" }],
  list_changes: (w) => [
    {},
    { response_format: "detailed" },
    { object: "transaction", object_id: "zzyx-t6" },
    ...w.changes.map((session) => ({ session, response_format: "detailed" })),
  ],
  get_run: () => [{ run_id: "none" }],
  export_data: () => [{}, { format: "csv" }],
  list_connections: () => [{}],
  get_bank_matches: () => [{ connection: "item-zzyx" }],
  start_run: () => [{ run_id: "job-1", name: "Job" }],
  update_transactions: () => [
    { updates: [{ id: "zzyx-t1", set: { notes: "seen" } }] },
    { ids: ["zzyx-t6", "zzyx-t1"], set: { reviewed: true } },
    { ids: ["zzyx-t1"], set: { category: "c2" } },
    { ids: ["t1", "zzyx-t1"], set: { notes: "seen" } },
    { ids: ["t1"], set: { account: H1 } },
    { ids: ["t1"], set: { account: "Zzyx Vault" } },
    { ids: ["t1"], set: { account: "nothing" } },
    { ids: ["t1"], set: { category: "nothing" } },
    { query: { account: [H1] }, set: { notes: "seen" } },
    { query: { account: ["nothing"] }, set: { notes: "seen" } },
    { query: { tag: ["Trip"] }, set: { notes: "seen" } },
    { query: { text: "a" }, set: { category: "c2" } },
    { ids: ["t6", "t4", "t7"], set: { notes: "linked" } },
  ],
  split_transaction: () => [
    { id: "t8", lines: [{ category: "c2", amount_cents: -350 }, { category: "c1" }] },
    { id: "zzyx-t1", lines: [{ amount_cents: -7_131_317, category: "c2" }] },
    { id: "t6", amount_cents: -100 },
    { id: "t7", amount_cents: -100 },
  ],
  link_transactions: () => [
    { kind: "transfer", action: "link", out_id: "t10", in_id: "t11" },
    { kind: "payback", action: "link", charge_id: "t10", payback_id: "t11" },
    { kind: "payback", action: "link", charge_id: "zzyx-t1", payback_id: "t3" },
    { kind: "payback", action: "link", charge_id: "t1", payback_id: "zzyx-t5" },
    { kind: "payback", action: "link", charge_id: "t1", payback_id: "t4" },
    { kind: "payback", action: "link", charge_id: "t1", payback_id: "t4", replace: true },
    { kind: "payback", action: "unlink", charge_id: "t6", payback_id: "zzyx-t4" },
    { kind: "payback", action: "unlink", payback_id: "t4" },
    { kind: "payback", action: "unlink", charge_id: "t6" },
    { kind: "transfer", action: "link", out_id: "t1", in_id: "zzyx-t2" },
    { kind: "transfer", action: "link", out_id: "t7", in_id: "t3" },
    { kind: "transfer", action: "unlink", out_id: "t7" },
    { kind: "transfer", action: "unlink", out_id: "zzyx-t1", in_id: "zzyx-t2" },
  ],
  delete_transactions: () => [
    { ids: ["t8"] },
    { ids: ["zzyx-t1"], unlink: true },
    { ids: ["t4"] },
    { ids: ["t4"], unlink: true },
    { ids: ["t6"], unlink: true },
    { ids: ["t7"] },
    { ids: ["t7"], unlink: true },
    { query: { account: [H2] }, unlink: true },
    { query: { text: "a" }, unlink: true },
  ],
  save_rule: () => [
    { criteria: match("Market"), actions: recat },
    { criteria: { ...match("Zzy"), account_ids: [H1] }, actions: recat },
    { criteria: { account_ids: ["nothing"] }, actions: recat },
    { criteria: { ...match("Market"), account_ids: ["a1"] }, actions: recat },
    { id: "r-hidden", criteria: { ...match("Market"), account_ids: ["a1"] }, actions: recat },
    { id: "r-mixed", criteria: { ...match("Market"), account_ids: ["a1"] }, actions: recat },
  ],
  reorder_rules: () => [{ order: ["r-mixed", "r-hidden"] }, { order: [] }, { order: ["nothing"] }],
  apply_rules: () => [{}, { rule: "r-hidden" }, { rule: "r-mixed" }, { rule: "nothing" }],
  set_plan: () => [{ month: "2030-02", lines: [{ category: "c1", planned_cents: 500 }] }],
  save_category: () => [{ id: "c2", name: "Home" }, { name: "Food" }],
  merge_categories: () => [{ from: "c1", into: "c2" }],
  save_tag: () => [{ name: "Work" }, { name: "Trip" }],
  save_saved_filter: (w) => [
    { name: "Mine", query: { account: ["a1"] } },
    { name: "Mine", query: { account: [H1] } },
    { name: "Mine", query: { account: ["nothing"] } },
    { id: w.hiddenFilter, name: "Taken over", query: { text: "a" } },
    { id: w.hiddenFilter, name: "Taken over" },
    { id: w.mixedFilter, query: { account: ["a1"] } },
    { id: w.mixedFilter, name: "Renamed" },
    { name: "Zzyx view", query: { text: "a" } },
  ],
  add_transaction: () =>
    [H1, "Zzyx Vault", "Zzy", "nothing", "a1", "a3"].map((account) => ({
      account,
      merchant: "Kiosk",
      amount_cents: -100,
    })),
  delete_account: () =>
    [H1, "Zzyx Vault", "Zzy", "nothing", "a1", "a3"].map((account) => ({ account })),
  set_balance: () =>
    [H1, "Zzyx Vault", "Zzy", "nothing", "a1", "a3"].map((account) => ({
      account,
      balance_cents: 100,
    })),
  create_account: () => [{ name: "Wallet", type: "cash", balance_cents: 0 }],
  update_account: () => [
    { account: H1, name: "Mine" },
    { account: "Zzyx Vault", hidden: true },
    { account: "Zzy", name: "Mine" },
    { account: "nothing", name: "Mine" },
    { account: "a1", name: "Zzyx Vault" },
    { account: "a3", hidden: true },
  ],
  decide: () => [
    { recurring: { stream_key: `zzyx club|${H1}`, decision: "rejected" } },
    { recurring: { stream_key: "nothing", decision: "rejected" } },
    { insight: { key: "zzyx-note" } },
    { insight: { key: "nothing" } },
    { recurring: { stream_key: "market|a1", decision: "confirmed" } },
  ],
  set_bill: () => [
    { transaction_id: "zzyx-t1", is_bill: true },
    { bill_id: `zzyx club|${H1}`, is_bill: false },
    { transaction_id: "t1", is_bill: true },
  ],
  save_schedule_entry: (w) => [
    { entries: [{ id: w.hiddenBill, name: "Water" }] },
    { entries: [{ id: w.hiddenBill, amount_cents: -100 }] },
    { entries: [entry("Water", H1, -100)] },
    { entries: [entry("Water", "a1", -100)] },
    { entries: [{ id: "nothing", name: "Water" }] },
  ],
  decide_schedule_entry: (w) => [
    { decisions: [{ id: `zzyx club|${H1}`, decision: "dismiss" }] },
    { decisions: [{ id: w.hiddenBill, decision: "dismiss" }] },
  ],
  delete_schedule_entry: (w) => [
    { ids: [`zzyx club|${H1}`] },
    { ids: [w.hiddenBill] },
    { ids: ["nothing"] },
  ],
  import_statement: () => [csv("a3"), csv(H2), csv("Zzyx Reserve"), csv("nothing")],
  delete_item: (w) => [
    { kind: "rule", id: "r-hidden" },
    { kind: "rule", id: "r-mixed" },
    { kind: "saved_filter", id: w.hiddenFilter },
    { kind: "saved_filter", id: w.mixedFilter },
    { kind: "tag", id: "nothing" },
    { kind: "tag", id: w.tagId },
  ],
  undo_change: (w) => [
    { change_id: w.hiddenChange },
    ...w.changes.map((change_id) => ({ change_id })),
    ...w.changes.map((session_id) => ({ session_id })),
    { change_ids: w.changes },
  ],
  set_preferences: () => [{ values: { showCents: true } }],
  merge_transactions: () => [
    { pairs: [{ keep_id: "t1", remove_id: "zzyx-t6" }] },
    { pairs: [{ keep_id: "zzyx-t6", remove_id: "t1" }] },
    { pairs: [{ keep_id: "t2", remove_id: "t7" }] },
    { pairs: [{ keep_id: "t1", remove_id: "t7" }] },
    { pairs: [{ keep_id: "t1", remove_id: "t6" }] },
    { pairs: [{ keep_id: "t8", remove_id: "t9" }] },
  ],
  merge_accounts: () => [
    { from_account: "a3", into_account: "a1", move_unpaired: true },
    { from_account: H2, into_account: "a1", move_unpaired: true },
    { from_account: "a3", into_account: "Zzyx Vault" },
    { from_account: "nothing", into_account: "a1" },
  ],
  sync_now: () => [{}],
  undo_sync_run: () => [{ run_id: "nothing" }],
  resume_connection: () => [{ connection: "item-zzyx" }],
  mark_repaired: () => [{ connection: "item-zzyx" }],
  decide_bank_matches: () => [{ connection: "item-zzyx", action: "cancel" }],
};

const withoutAsked = (reply: string, args: object) => {
  const asked: string[] = [];
  JSON.stringify(args, (_, v) => {
    if (typeof v === "string") asked.push(v);
    return v;
  });
  return asked
    .filter((s) => HIDDEN.test(s))
    .sort((a, b) => b.length - a.length)
    .reduce((text, s) => text.split(s).join("?"), reply);
};

const madeUp = (w: World, args: object): object =>
  JSON.parse(
    JSON.stringify(args)
      .replaceAll("zzyx", "qqqq")
      .replaceAll("Zzy", "Qqq")
      .replaceAll("r-hidden", "r-absent")
      .replaceAll(w.hiddenFilter, "manual:absent-filter")
      .replaceAll(w.hiddenBill, "manual:absent-bill")
      .replaceAll(w.hiddenChange, "absent-change"),
  );

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

const wording = (replies: unknown, args: object) => {
  const asked: string[] = [];
  JSON.stringify(args, (_, v) => {
    if (typeof v === "string") asked.push(v);
    return v;
  });
  return asked
    .filter((s) => s.length > 2)
    .sort((a, b) => b.length - a.length)
    .reduce((text, s) => text.split(s).join("?"), JSON.stringify(replies))
    .replace(UUID, "U");
};

const send = async (w: World, name: string, scope: string, args: object) => {
  if (scope === "ledger:read") return [await w.call(name, args)];
  const dry = await w.call(name, { ...args, dry_run: true });
  const handle = dry.preview_handle ?? dry.data?.preview_handle;
  const commit = { ...args, dry_run: false, ...(handle ? { preview_handle: handle } : {}) };
  return [dry, await w.call(name, commit)];
};

const NOTHING_HIDDEN_TO_NAME = [
  "create_account",
  "save_tag",
  "get_overview",
  "list_accounts",
  "get_cash_flow",
  "get_recurring",
  "get_schedule",
  "get_investments",
  "get_plan",
  "get_review_queue",
  "get_paybacks",
  "get_spending",
  "get_run",
  "start_run",
  "reorder_rules",
  "set_plan",
  "save_category",
  "merge_categories",
  "set_preferences",
  "export_data",
  "list_connections",
  "sync_now",
  "undo_sync_run",
  "resume_connection",
  "mark_repaired",
  "get_bank_matches",
  "decide_bank_matches",
];

describe("a connection limited to some accounts, over every tool", () => {
  it.each(TOOLS.map((t) => t.name).filter((name) => !NOTHING_HIDDEN_TO_NAME.includes(name)))(
    "%s is asked for something hidden",
    async (name) => {
      const w = await household();
      const twins = (CASES[name]?.(w) ?? []).filter((args) =>
        /qqqq|Qqq|absent/.test(JSON.stringify(madeUp(w, args))),
      );
      expect(twins).not.toEqual([]);
    },
  );

  it("has a case for every tool in the registry", () => {
    expect(TOOLS.map((t) => t.name).filter((name) => !CASES[name])).toEqual([]);
  });

  it.each(TOOLS.map((t) => [t.name, t.scope] as const))(
    "%s shows and changes nothing of the other accounts",
    async (name, scope) => {
      const count = CASES[name]?.(await household()).length ?? 0;
      let written = 0;
      for (let i = 0; i < count; i++) {
        const w = await household();
        const args = CASES[name]?.(w)[i] as object;
        const { name: given } = args as { name?: string };
        const rows = async () =>
          (await w.hiddenRows()).filter((r) => !given || /zzyx/i.test(r.split(given).join("?")));
        const before = await rows();
        const replies = await send(w, name, scope, args);
        if (scope !== "ledger:read" && replies.at(-1).ok) written++;
        const said = JSON.stringify(args);
        expect.soft(withoutAsked(JSON.stringify(replies), args), said).not.toMatch(HIDDEN);
        expect.soft(await rows(), said).toEqual(before);
        const other = await household();
        const absent = madeUp(other, CASES[name]?.(other)[i] as object);
        if (!/qqqq|Qqq|absent/.test(JSON.stringify(absent))) continue;
        expect
          .soft(wording(replies, args), `${said} answers like an unknown id`)
          .toEqual(wording(await send(other, name, scope, absent), absent));
      }
      if (MUST_WRITE.includes(name))
        expect(written, "commits that went through").toBeGreaterThan(0);
    },
    60_000,
  );
});
