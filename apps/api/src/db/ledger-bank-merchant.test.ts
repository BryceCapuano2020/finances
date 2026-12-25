import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { listedRows, spentInRange } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "./ledger.ts";

const row = { merchant: "Sample Diner", amountCents: -2400 };
const pending = makeTransaction({
  ...row,
  id: "monarch:p",
  date: "2026-12-10",
  rawDescription: "AUTH SAMPLE",
  pending: true,
  notes: "with friends",
});
const posted = makeTransaction({
  ...row,
  id: "monarch:q",
  date: "2026-12-11",
  rawDescription: "DONE SAMPLE",
});

const start = async (text: string) => {
  const db = testD1();
  const ledger = d1Ledger(db);
  await ledger.upsertAccounts([makeAccount()]);
  await ledger.upsertCategories([makeCategory()]);
  await ledger.upsertTransactions([pending]);
  await db
    .prepare("INSERT INTO rules (id, source, criteria_json, actions_json) VALUES ('r1','app',?,?)")
    .bind(JSON.stringify({ statementContains: text }), '{"setMerchant":"Diner Co"}')
    .run();
  const apply = () => ledger.applyRuleToExisting(null, "2026-12-12");
  await apply();
  await ledger.upsertTransactions([posted]);
  const read = () => ledger.snapshot("2026-01-01", "2026-12-12");
  const shown = async () => {
    const snapshot = await read();
    return [
      listedRows(snapshot).map((t) => t.id),
      spentInRange(snapshot, "2026-12-01", "2026-12-12"),
    ];
  };
  return { db, ledger, apply, read, shown };
};

const once = [["monarch:q"], 2400];

describe("a rule's rename keeps the bank's name for pairing", () => {
  it.each(["AUTH", "DONE", "SAMPLE"])("pairs when the rule hits %s", async (text) => {
    const { apply, shown } = await start(text);
    await apply();
    expect(await shown()).toEqual(once);
  });

  it("stays paired when the rule is applied to past rows, changed and deleted", async () => {
    const { db, apply, shown, read } = await start("DONE");
    await apply();
    await db.prepare(`UPDATE rules SET actions_json = '{"setMerchant":"Diner Two"}'`).run();
    await apply();
    expect(await shown()).toEqual(once);
    await db.prepare("DELETE FROM rules").run();
    await apply();
    expect(await shown()).toEqual(once);
    const kept = (await read()).transactions.find((t) => t.id === "monarch:p");
    expect(kept?.notes).toBe("with friends");
  });

  it("stays paired when the apply is undone", async () => {
    const { ledger, shown } = await start("DONE");
    const applied = await ledger.applyRuleToExisting(null, "2026-12-12");
    if (!applied.ok) throw new Error(applied.message);
    await ledger.restoreStates(applied.before);
    expect(await shown()).toEqual(once);
  });
});

const migrations = join(import.meta.dirname, "..", "..", "migrations");

describe("the bank's name of a row from before the column", () => {
  it("is the first name the change log holds, else the name it has", () => {
    const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
    const files = readdirSync(migrations).sort();
    const run = (file: string) => db.exec(readFileSync(join(migrations, file), "utf8"));
    for (const file of files.filter((f) => f < "0633")) run(file);
    const insert = db.prepare(
      "INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, notes, pending, reviewed) VALUES (?, 'a1', '2026-12-10', -100, ?, '', '', 0, 0)",
    );
    for (const id of ["synced", "older", "plain"]) insert.run(id, "Diner Two");
    const log = (seq: number, id: string, before: string | null, after: string) => {
      db.prepare(
        "INSERT INTO change_batches (seq, id, at, actor_json) VALUES (?, ?, '', '{}')",
      ).run(seq, `b${seq}`);
      db.prepare(
        "INSERT INTO change_rows (batch_id, tbl, key_json, before_json, after_json) VALUES (?, 'transactions', ?, ?, ?)",
      ).run(
        `b${seq}`,
        JSON.stringify([id]),
        before && JSON.stringify({ merchant: before }),
        JSON.stringify({ merchant: after }),
      );
    };
    log(1, "synced", null, "Sample Diner");
    log(2, "synced", "Sample Diner", "Diner Co");
    log(3, "synced", "Diner Co", "Diner Two");
    log(5, "older", "Diner Co", "Diner Two");
    log(4, "older", "Sample Diner", "Diner Co");
    for (const file of files.filter((f) => f >= "0633")) run(file);
    insert.run("new", "Sample Stall");
    expect(db.prepare("SELECT id, bank_merchant FROM transactions ORDER BY id").all()).toEqual(
      [
        ["new", "Sample Stall"],
        ["older", "Sample Diner"],
        ["plain", "Diner Two"],
        ["synced", "Sample Diner"],
      ].map(([id, bank_merchant]) => ({ id, bank_merchant })),
    );
  });
});
