import { beforeEach, describe, expect, it } from "vitest";
import { dump } from "../../../test/changes/fixture.ts";
import { racing } from "../../../test/changes/race.ts";
import { testD1 } from "../../../test/d1.ts";
import { d1Ledger } from "../ledger.ts";
import { byKey, changeLog } from "./capture.ts";
import { changeBatch } from "./read.ts";
import { TRACKED, type Tracked } from "./tracked.ts";

const NOW = () => "2030-01-15T00:00:00Z";

const PARENTS = [
  "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('a1', 'demo', 'e1', 'Spare', 'Bank', 'cash', 'checking', 100, 'x')",
  "INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled) VALUES ('c1', 'One', 'g', 'expense', 0, '', 0), ('a', 'A', 'g', 'expense', 0, '', 0), ('b', 'B', 'g', 'expense', 0, '', 0), ('c', 'C', 'g', 'expense', 0, '', 0)",
  "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES ('t1', 'a1', '2030-01-02', -100, 'Shop', 'SHOP', '', 0, 0), ('t2', 'a1', '2030-01-03', 100, 'Shop', 'SHOP', '', 0, 0)",
  "INSERT INTO tags (id, name) VALUES ('g1', 'first'), ('g2', 'second')",
  "INSERT INTO plaid_items (item_id, institution_name, access_token_enc, created_at, updated_at) VALUES ('a', 'Bank', 'x', 'x', 'x'), ('b', 'Bank', 'x', 'x', 'x'), ('c', 'Bank', 'x', 'x', 'x')",
];

const FIXED: Record<string, string> = {
  account_id: "a1",
  category_id: "c1",
  transaction_id: "t1",
  out_id: "t1",
  in_id: "t2",
  charge_id: "t1",
  payback_id: "t2",
  kind: "bill",
  state: "confirmed",
  decision: "confirmed",
  month: "2030-01",
  criteria_json: "{}",
  actions_json: "{}",
};

interface Column {
  name: string;
  type: string;
  notnull: number;
  pk: number;
  dflt_value: string | null;
}

const seeded = async () => {
  const db = testD1();
  for (const sql of PARENTS) await db.prepare(sql).run();
  return db;
};

const setup = async (def: Tracked) => {
  const db = await seeded();
  const columns = (await db.prepare(`PRAGMA table_info(${def.table})`).all<Column>()).results;
  const field = def.columns.filter((c) => !def.keys.includes(c)).at(-1) as string;
  const numeric = columns.find((c) => c.name === field)?.type !== "TEXT";
  const values = numeric ? [1, 2, 3] : ["a", "b", "c"];
  const required = columns.filter((c) => c.notnull || c.pk);
  const row: Record<string, unknown> = Object.fromEntries(
    required.map((c) => [c.name, FIXED[c.name] ?? (c.type === "TEXT" ? "new" : 1)]),
  );
  const key = def.keys.map((k) => row[k]);
  const where = def.keys.map((k) => `${k} = ?`).join(" AND ");
  const insert = (value: unknown) => {
    const full = { ...row, [field]: value };
    const names = Object.keys(full);
    return db
      .prepare(
        `INSERT INTO ${def.table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
      )
      .bind(...Object.values(full));
  };
  return {
    db,
    values,
    insert,
    restorable: required.every(
      (c) => c.dflt_value !== null || def.columns.includes(c.name) || c.name in (def.fill ?? {}),
    ),
    update: (value: unknown) =>
      db.prepare(`UPDATE ${def.table} SET ${field} = ? WHERE ${where}`).bind(value, ...key),
    remove: () => db.prepare(`DELETE FROM ${def.table} WHERE ${where}`).bind(...key),
    value: async () =>
      (
        await db
          .prepare(`SELECT ${field} AS v FROM ${def.table} WHERE ${where}`)
          .bind(...key)
          .first<{ v: unknown }>()
      )?.v,
    change: (statement: D1PreparedStatement) =>
      changeLog(db, { kind: "user" }, NOW).write([byKey(def.table, ...key)], [statement], {
        id: "b1",
      }),
  };
};

const raced = async (db: D1Database, edit: () => Promise<unknown>, id = "b1") => {
  const outcome = await d1Ledger(racing(db, edit), NOW).undoChange(id, false);
  expect(outcome).toMatchObject({ kind: "stale", raced: true });
  expect(await changeBatch(db, id)).not.toHaveProperty("undoneBy");
};

const TABLES = TRACKED.filter((t) => t.table !== "goals" && !t.tagSet);

describe.each(TABLES)("undo of $table checks the row in the write that restores it", (def) => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup(def);
  });

  const changed = async () => {
    await t.insert(t.values[0]).run();
    await t.change(t.update(t.values[1]));
  };

  it("keeps an edit made to a changed row", async () => {
    await changed();
    await raced(t.db, () => t.update(t.values[2]).run());
    expect(await t.value()).toBe(t.values[2]);
  });

  it("stops when the changed row was deleted", async () => {
    await changed();
    await raced(t.db, () => t.remove().run());
    expect(await t.value()).toBeUndefined();
  });

  it("stops when a created row was already deleted again", async () => {
    if (!t.restorable) return;
    await t.change(t.insert(t.values[1]));
    await raced(t.db, () => t.remove().run());
    expect(await t.value()).toBeUndefined();
  });

  it("keeps an edit made while redoing", async () => {
    await changed();
    const undone = await d1Ledger(t.db, NOW).undoChange("b1", false);
    if (undone.kind !== "done") throw new Error(undone.kind);
    await raced(t.db, () => t.update(t.values[2]).run(), undone.batch.id);
    expect(await t.value()).toBe(t.values[2]);
  });

  it("keeps a deleted row someone else created again", async () => {
    if (!t.restorable) return;
    await t.insert(t.values[0]).run();
    await t.change(t.remove());
    await raced(t.db, () => t.insert(t.values[2]).run());
    expect(await t.value()).toBe(t.values[2]);
  });

  it("keeps an edit made to a created row", async () => {
    if (!t.restorable) return;
    await t.change(t.insert(t.values[1]));
    await raced(t.db, () => t.update(t.values[2]).run());
    expect(await t.value()).toBe(t.values[2]);
  });
});

it("keeps a tag added to a transaction", async () => {
  const db = await seeded();
  const tag = (id: string) =>
    db.prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t1', ?)").bind(id);
  const log = changeLog(db, { kind: "user" }, NOW);
  await log.write([byKey("transaction_tags", "t1")], [tag("g1")], { id: "b1" });
  await raced(db, () => tag("g2").run());
  expect((await db.prepare("SELECT tag_id FROM transaction_tags").all()).results).toHaveLength(2);
});

const CHILD = {
  "a tag on a created transaction": {
    parent: ["transactions", "t9"],
    create:
      "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES ('t9', 'a1', '2030-01-02', -1, 'Shop', 'SHOP', '', 0, 0)",
    child: "INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t9', 'g1')",
  },
  "a link to a created transaction": {
    parent: ["transactions", "t9"],
    create:
      "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES ('t9', 'a1', '2030-01-02', -1, 'Shop', 'SHOP', '', 0, 0)",
    child: "INSERT INTO transfer_pairs (id, out_id, in_id, confirmed) VALUES ('p1', 't9', 't2', 1)",
  },
  "a transaction given a created tag": {
    parent: ["tags", "g9"],
    create: "INSERT INTO tags (id, name) VALUES ('g9', 'nine')",
    child: "INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t1', 'g9')",
  },
  "a balance on a created account": {
    parent: ["accounts", "a9"],
    create:
      "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('a9', 'demo', 'e9', 'New', 'Bank', 'cash', 'checking', 1, 'x')",
    child:
      "INSERT INTO account_balances (account_id, date, balance_cents) VALUES ('a9', '2030-01-01', 1)",
  },
  "a category given to an override": {
    parent: ["categories", "c9"],
    create:
      "INSERT INTO categories (id, name, grp, kind, rollover, emoji, disabled) VALUES ('c9', 'Nine', 'g', 'expense', 0, '', 0)",
    child:
      "INSERT INTO transaction_overrides (transaction_id, category_id, category_override, updated_at) VALUES ('t1', 'c9', 1, 'x')",
  },
} as const;

it.each(Object.entries(CHILD))("keeps %s", async (_, { parent, create, child }) => {
  const db = await seeded();
  const [table, id] = parent;
  await changeLog(db, { kind: "user" }, NOW).write([byKey(table, id)], [db.prepare(create)], {
    id: "b1",
  });
  let after: unknown;
  await raced(db, async () => {
    await db.prepare(child).run();
    after = await dump(db);
  });
  expect(await dump(db)).toEqual(after);
});

const GONE = {
  "a transaction whose override is restored": {
    table: "transaction_overrides",
    statement:
      "INSERT INTO transaction_overrides (transaction_id, notes, updated_at) VALUES ('t1', 'mine', 'x')",
    edit: "DELETE FROM transactions WHERE id = 't1'",
  },
  "a transaction whose tags are restored": {
    table: "transaction_tags",
    statement: "INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t1', 'g1')",
    edit: "DELETE FROM transactions WHERE id = 't1'",
  },
  "a tag about to be put back": {
    table: "transaction_tags",
    statement: "DELETE FROM transaction_tags",
    edit: "DELETE FROM tags WHERE id = 'g2'",
  },
} as const;

it.each(Object.entries(GONE))("stops for %s", async (_, { table, statement, edit }) => {
  const db = await seeded();
  await db
    .prepare("INSERT INTO transaction_tags (transaction_id, tag_id) VALUES ('t1', 'g2')")
    .run();
  await changeLog(db, { kind: "user" }, NOW).write([byKey(table, "t1")], [db.prepare(statement)], {
    id: "b1",
  });
  let after: unknown;
  await raced(db, async () => {
    await db.prepare(edit).run();
    after = await dump(db);
  });
  expect(await dump(db)).toEqual(after);
});
