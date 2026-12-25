import { expect, it } from "vitest";
import { makeCategory } from "../../../test/builders.ts";
import { testD1 } from "../../../test/d1.ts";
import { seeded } from "../../../test/plan.ts";
import { d1Ledger } from "../ledger.ts";
import { byKey, changeLog } from "./capture.ts";

const NOW = () => "2030-01-15T00:00:00Z";

const GONE = `
  SELECT 'override category ' || category_id AS link FROM transaction_overrides WHERE category_id NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'override of ' || transaction_id FROM transaction_overrides WHERE transaction_id NOT IN (SELECT id FROM transactions)
  UNION ALL SELECT 'split category ' || json_extract(j.value, '$.categoryId') FROM transaction_splits, json_each(lines_json) j WHERE json_extract(j.value, '$.categoryId') NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'split of ' || transaction_id FROM transaction_splits WHERE transaction_id NOT IN (SELECT id FROM transactions)
  UNION ALL SELECT 'rule category ' || json_extract(actions_json, '$.setCategoryId') FROM rules WHERE json_extract(actions_json, '$.setCategoryId') NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'rule tag ' || j.value FROM rules, json_each(actions_json, '$.addTags') j WHERE j.value NOT IN (SELECT id FROM tags)
  UNION ALL SELECT 'rule account ' || j.value FROM rules, json_each(criteria_json, '$.accountIds') j WHERE j.value NOT IN (SELECT id FROM accounts)
  UNION ALL SELECT 'filter category ' || j.value FROM saved_filters, json_each(query_json, '$.categoryIds') j WHERE j.value NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'filter tag ' || j.value FROM saved_filters, json_each(query_json, '$.tagIds') j WHERE j.value NOT IN (SELECT id FROM tags)
  UNION ALL SELECT 'filter account ' || j.value FROM saved_filters, json_each(query_json, '$.accountIds') j WHERE j.value NOT IN (SELECT id FROM accounts)
  UNION ALL SELECT 'off ' || j.value FROM budget_settings, json_each(off_category_ids_json) j WHERE j.value NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'bill category ' || category_id FROM schedule_entries WHERE category_id NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'bill account ' || account_id FROM schedule_entries WHERE account_id NOT IN (SELECT id FROM accounts)
  UNION ALL SELECT 'charge category ' || category_id FROM transactions WHERE category_id NOT IN (SELECT id FROM categories)
  UNION ALL SELECT 'line category ' || category_id FROM budget_lines WHERE category_id NOT IN (SELECT id FROM categories)`;

const CHARGE =
  "INSERT OR IGNORE INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES (?1, ?2, '2030-01-02', -100, 'Shop', 'SHOP', '', 0, 0)";

const play = async (seed: number) => {
  const pick = seeded(seed);
  const db = testD1();
  let n = 0;
  const store = d1Ledger(db, NOW, () => `n${++n}`);
  const write = (table: string, key: string, sql: string, ...params: unknown[]) =>
    changeLog(db, { kind: "user" }, NOW).write(
      [byKey(table, key)],
      [db.prepare(sql).bind(...params)],
    );
  const account = (id: string) =>
    write(
      "accounts",
      id,
      "INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES (?1, 'demo', ?1, 'Spare', 'Bank', 'cash', 'checking', 1, 'x')",
      id,
    );
  const category = () => {
    const { id: _, ...input } = makeCategory({ name: `c${++n}` });
    return store.createCategory(input);
  };
  const some = async (table: string) => {
    const ids = (await db.prepare(`SELECT id FROM ${table} ORDER BY id`).all<{ id: string }>())
      .results;
    return ids.length ? (ids[pick(ids.length)] as { id: string }).id : null;
  };
  await account("a0");
  await write("transactions", "t0", CHARGE, "t0", "a0");
  await category();
  const start = (await store.changes(null, 200)).batches.length;

  const actions = [
    category,
    () => store.createTag(`tag${++n}`),
    () => account(`a${++n}`),
    async () => {
      const id = `t${++n}`;
      await write("transactions", id, CHARGE, id, await some("accounts"));
    },
    async () => {
      const [charge, into] = [await some("transactions"), await some("categories")];
      if (charge && into) await store.setOverride(charge, { categoryId: into });
    },
    async () => {
      const [charge, into] = [await some("transactions"), await some("categories")];
      if (charge && into)
        await write(
          "transaction_splits",
          charge,
          "INSERT OR REPLACE INTO transaction_splits (transaction_id, lines_json) VALUES (?, ?)",
          charge,
          JSON.stringify([{ categoryId: into, amountCents: -100 }]),
        );
    },
    async () => {
      const [charge, tag] = [await some("transactions"), await some("tags")];
      if (charge && tag) await store.setTransactionTags(charge, [tag]);
    },
    async () => {
      const [into, tag, from] = [
        await some("categories"),
        await some("tags"),
        await some("accounts"),
      ];
      await store.createRule({
        criteria: from ? { accountIds: [from] } : {},
        actions: { ...(into ? { setCategoryId: into } : {}), ...(tag ? { addTags: [tag] } : {}) },
      } as never);
    },
    async () => {
      const [into, tag, from] = [
        await some("categories"),
        await some("tags"),
        await some("accounts"),
      ];
      await store.createSavedFilter({
        name: `f${++n}`,
        query: {
          categoryIds: into ? [into] : [],
          tagIds: tag ? [tag] : [],
          accountIds: from ? [from] : [],
        },
      });
    },
    async () => {
      const off = await some("categories");
      await store.saveBudgetSettings({
        savingsTargetCents: n,
        offCategoryIds: off ? [off] : [],
        sinkingFunds: [],
      });
    },
    async () => {
      const id = `e${++n}`;
      await write(
        "schedule_entries",
        id,
        "INSERT INTO schedule_entries (id, kind, name, payees_json, amount_cents, amount_varies, cadence_json, anchor, state, strength, dismissed_edits_json, updated_at, category_id, account_id) VALUES (?, 'bill', 'Shop', '[]', 100, 0, '{}', '2030-01-01', 'confirmed', 'strong', '[]', 'x', ?, ?)",
        id,
        await some("categories"),
        await some("accounts"),
      );
    },
    async () => {
      const [from, into] = [await some("categories"), await some("categories")];
      if (from && into && from !== into) await store.mergeCategory(from, into);
    },
    async () => {
      const into = await some("categories");
      if (into) await store.setBudgetLine("2030-01", into, 100);
    },
  ];

  const gone = async () =>
    (
      await db.batch<Record<string, string | null>>(
        GONE.split("UNION ALL").map((sql) => db.prepare(sql)),
      )
    ).flatMap((r) =>
      r.results.flatMap((row) => Object.values(row).filter((link) => link !== null)),
    );

  for (let step = 0; step < 7; step++)
    await (actions[pick(actions.length)] as () => Promise<unknown>)();

  for (let round = 0; round < 4; round++) {
    const all = (await store.changes(null, 200)).batches.filter((b) => !b.undoneBy);
    const mine = round < 2 ? all.slice(0, all.length - start) : all.slice(0, 6);
    const share = 1 + pick(3);
    const chosen = mine.filter(() => pick(4) < share).map((b) => b.id);
    if (!chosen.length) continue;
    const before = new Set(await gone());
    const how = pick(3);
    if (how === 0) for (const id of chosen) await store.undoChange(id, false);
    else if (how === 1) await store.undoGroup(chosen);
    else {
      await db
        .prepare(
          "UPDATE change_batches SET session_id = ? WHERE id IN (SELECT value FROM json_each(?))",
        )
        .bind(`s${round}`, JSON.stringify(chosen))
        .run();
      await store.undoSession(`s${round}`);
    }
    expect({ seed, round, how, added: (await gone()).filter((l) => !before.has(l)) }).toEqual({
      seed,
      round,
      how,
      added: [],
    });
  }
};

it("never leaves a link to something gone, over random series", async () => {
  for (let seed = 1; seed <= 200; seed++) await play(seed);
}, 60_000);
