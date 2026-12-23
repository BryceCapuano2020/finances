import { describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { testD1 } from "../../../test/d1.ts";
import { writeFixture } from "../../../test/mcp/write-fixture.ts";
import { changeRoutes } from "../../routes/changes.ts";
import { d1Ledger } from "../ledger.ts";
import { byKey, changeLog } from "./capture.ts";

const account = (id: string) =>
  `INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('${id}', 'demo', '${id}', 'Spare', 'Bank', 'cash', 'checking', 100, 'x')`;
const category = (id: string) =>
  `INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled) VALUES ('${id}', '${id}', 'g', 'expense', 0, '', 0)`;
const charge = (id: string) =>
  `INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES ('${id}', 'a1', '2030-01-02', -100, 'Shop', 'SHOP', '', 0, 0)`;

const TARGETS = {
  categories: category("new"),
  tags: "INSERT INTO tags (id, name) VALUES ('new', 'new')",
  accounts: account("new"),
  transactions: charge("new"),
};

const rule = (criteria: object, actions: object) =>
  `INSERT INTO rules (id, source, criteria_json, actions_json, position) VALUES ('r', 'user', '${JSON.stringify(criteria)}', '${JSON.stringify(actions)}', 1)`;
const filter = (query: object) =>
  `INSERT INTO saved_filters (id, name, query_json) VALUES ('f', 'f', '${JSON.stringify(query)}')`;
const settings = (column: string, value: unknown) =>
  `INSERT OR REPLACE INTO budget_settings (id, savings_target_cents, capped_category_ids_json, off_category_ids_json, sinking_funds_json, buffer_target_cents) VALUES (1, 0, '[]', '[]', '[]', 0); UPDATE budget_settings SET ${column} = '${JSON.stringify(value)}'`;
const stream = (column: string) =>
  `INSERT INTO recurring_streams (id, source, merchant, cadence, amount_cents, ${column}) VALUES ('s', 'user', 'Shop', 'monthly', 100, 'new')`;
const entry = (column: string) =>
  `INSERT INTO schedule_entries (id, kind, name, payees_json, amount_cents, amount_varies, cadence_json, anchor, state, strength, dismissed_edits_json, updated_at, ${column}) VALUES ('e', 'bill', 'Shop', '[]', 100, 0, '{}', '2030-01-01', 'confirmed', 'strong', '[]', 'x', 'new')`;

const LINKS: [keyof typeof TARGETS, string, string][] = [
  [
    "categories",
    "an override",
    "INSERT INTO transaction_overrides (transaction_id, category_id, updated_at) VALUES ('t1', 'new', 'x')",
  ],
  [
    "categories",
    "a split",
    `INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('t1', '[{"categoryId":"new","amountCents":-100}]')`,
  ],
  ["categories", "a rule", rule({}, { setCategoryId: "new" })],
  ["categories", "a payback rule", rule({}, { paybackCategoryId: "new" })],
  ["categories", "a saved filter", filter({ categoryIds: ["new"] })],
  ["categories", "an off category", settings("off_category_ids_json", ["new"])],
  ["categories", "a sinking fund", settings("sinking_funds_json", [{ categoryId: "new" }])],
  ["categories", "a recurring stream", stream("category_id")],
  ["categories", "a schedule entry", entry("category_id")],
  [
    "categories",
    "an earlier merge",
    "INSERT INTO category_merges (from_id, into_id) VALUES ('old', 'new')",
  ],
  ["tags", "a rule", rule({}, { addTags: ["new"] })],
  ["tags", "a saved filter", filter({ tagIds: ["new"] })],
  ["accounts", "a rule", rule({ accountIds: ["new"] }, {})],
  ["accounts", "a saved filter", filter({ accountIds: ["new"] })],
  [
    "accounts",
    "a goal",
    `INSERT INTO goals (id, source, name, target_cents, current_cents, monthly_planned_cents, account_ids_json) VALUES ('g', 'user', 'g', 1, 0, 0, '["new"]')`,
  ],
  ["accounts", "a recurring stream", stream("account_id")],
  ["accounts", "a schedule entry", entry("account_id")],
  [
    "transactions",
    "an override",
    "INSERT INTO transaction_overrides (transaction_id, notes, updated_at) VALUES ('new', 'n', 'x')",
  ],
  [
    "transactions",
    "a split",
    "INSERT INTO transaction_splits (transaction_id, lines_json) VALUES ('new', '[]')",
  ],
  [
    "transactions",
    "a flag",
    "INSERT INTO transaction_flags (transaction_id, reason) VALUES ('new', 'large')",
  ],
  [
    "accounts",
    "a merged import",
    "INSERT INTO merged_imports (transaction_id, account_id, kept_id, date) VALUES ('m', 'new', 't1', '2030-01-02')",
  ],
  [
    "accounts",
    "a removed bank row",
    "INSERT INTO removed_bank_rows (transaction_id, account_id, date, amount_cents, description) VALUES ('m', 'new', '2030-01-02', 1, 'x')",
  ],
  [
    "accounts",
    "a bank link",
    "INSERT INTO plaid_account_links (plaid_account_id, item_id, monarch_account_id, confirmed_at) VALUES ('p', 'i', 'new', 'x')",
  ],
  [
    "transactions",
    "a merged import",
    "INSERT INTO merged_imports (transaction_id, account_id, kept_id, date) VALUES ('m', 'a1', 'new', '2030-01-02')",
  ],
];

const seeded = async () => {
  const db = testD1();
  for (const sql of [account("a1"), charge("t1")]) await db.prepare(sql).run();
  let n = 0;
  const store = d1Ledger(
    db,
    () => "2030-01-15T00:00:00Z",
    () => `id${++n}`,
  );
  const create = async (table: keyof typeof TARGETS) => {
    const id = `made-${table}`;
    await changeLog(db, { kind: "user" }, () => "2030-01-15T00:00:00Z").write(
      [byKey(table, "new")],
      [db.prepare(TARGETS[table])],
      { id },
    );
    return id;
  };
  const post = async (path: string, body?: unknown) => {
    const res = await changeRoutes(() => store).request(path, {
      method: "POST",
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, ...((await res.json()) as { error?: string }) };
  };
  return { db, store, create, post };
};

const DEPENDS = "This cannot be undone on its own";

describe("an undo that would leave a link to something gone", () => {
  it.each(LINKS)("stops when %s is still named by %s", async (table, _, link) => {
    const t = await seeded();
    const made = await t.create(table);
    for (const sql of link.split("; ")) await t.db.prepare(sql).run();
    const before = await dump(t.db);
    expect(await t.post(`/changes/${made}/undo`)).toMatchObject({ status: 409, error: DEPENDS });
    expect(await dump(t.db)).toEqual(before);
  });

  it.each(["group", "session"])("stops a %s that skips the change in the middle", async (kind) => {
    const t = await seeded();
    await t.db.prepare(category("into")).run();
    const made = await t.create("categories");
    await t.store.setOverride("t1", { categoryId: "new" });
    const merged = (await t.store.mergeCategoryLogged("new", "into")).changeId as string;
    const before = await dump(t.db);
    if (kind === "group") {
      expect(await t.post("/changes/group/undo", { ids: [made, merged] })).toMatchObject({
        status: 409,
        error: DEPENDS,
      });
    } else {
      await t.db
        .prepare("UPDATE change_batches SET session_id = 's' WHERE id IN (?, ?)")
        .bind(made, merged)
        .run();
      expect(await t.post("/changes/sessions/s/undo")).toMatchObject({
        status: 409,
        error: DEPENDS,
      });
    }
    expect((await dump(t.db)).categories).toEqual(before.categories);
    expect((await dump(t.db)).transaction_overrides).toEqual(before.transaction_overrides);
  });

  it("is not stopped by a link that was already broken elsewhere", async () => {
    const t = await seeded();
    await t.db
      .prepare(
        "INSERT INTO transaction_overrides (transaction_id, category_id, updated_at) VALUES ('t1', 'long-gone', 'x')",
      )
      .run();
    const made = await t.create("categories");
    expect(await t.post(`/changes/${made}/undo`)).toMatchObject({ status: 200 });
  });
});

describe("the assistant", () => {
  it("is told the undo depends on another change", async () => {
    const f = await writeFixture();
    await changeLog(f.db, { kind: "user" }, () => "2030-02-01T12:00:00Z").write(
      [byKey("categories", "new")],
      [f.db.prepare(category("new"))],
      { id: "made" },
    );
    await f.db
      .prepare(
        "INSERT INTO transaction_overrides (transaction_id, category_id, updated_at) VALUES ('t1', 'new', 'x')",
      )
      .run();
    expect(await f.call("undo_change", { change_id: "made" })).toMatchObject({
      ok: false,
      error: { code: "stale", message: DEPENDS },
    });
  });
});

const pair = (table: string, a: string, b: string) =>
  `INSERT INTO ${table} (id, ${a}, ${b}, confirmed, dismissed) VALUES ('p', 'new', 't1', 1, 0)`;

describe("a link the database would drop on its own", () => {
  it.each([
    [
      "tags",
      "a tagged charge",
      "INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t1', 'new')",
    ],
    [
      "transactions",
      "its tags",
      "INSERT INTO tags (id, name) VALUES ('g', 'g'); INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('new', 'g')",
    ],
    ["transactions", "a transfer pair", pair("transfer_pairs", "out_id", "in_id")],
    ["transactions", "a payback link", pair("payback_links", "charge_id", "payback_id")],
  ] as const)("stops the undo of %s that would drop %s", async (table, _, link) => {
    const t = await seeded();
    const made = await t.create(table);
    for (const sql of link.split("; ")) await t.db.prepare(sql).run();
    const before = await dump(t.db);
    expect(await t.post(`/changes/${made}/undo`)).toMatchObject({ status: 409, error: DEPENDS });
    expect(await dump(t.db)).toEqual(before);
  });

  it.each(["tags", "transactions"] as const)(
    "lets a group undo take the tagging back together with the %s",
    async (removed) => {
      const t = await seeded();
      if (removed === "transactions") await t.db.prepare(TARGETS.tags).run();
      else await t.db.prepare(charge("new")).run();
      const made = await t.create(removed);
      await t.store.setTransactionTags("new", ["new"]);
      const tagged = (await t.store.changes(null, 1)).batches[0]?.id as string;
      expect(await t.post("/changes/group/undo", { ids: [made, tagged] })).toMatchObject({
        status: 200,
      });
    },
  );
});
