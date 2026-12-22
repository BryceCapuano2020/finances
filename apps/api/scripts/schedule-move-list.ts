import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { moveListing, scheduleMove } from "@finances/core";
import { ledgerReads } from "../src/db/ledger-read.ts";
import { carrySources } from "../src/db/ledger-schedule-carry.ts";

const migrations = join(import.meta.dirname, "..", "migrations");

const open = (path: string) => {
  const copy = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  copy.exec(readFileSync(path, "utf8"));
  for (const file of ["0119", "0120", "0121"]) {
    const name = readdirSync(migrations).find((f) => f.startsWith(file)) as string;
    try {
      copy.exec(readFileSync(join(migrations, name), "utf8"));
    } catch (error) {
      if (!/already exists|duplicate column/.test(String(error))) throw error;
    }
  }
  return copy;
};

const asD1 = (db: DatabaseSync) => {
  const statement = (sql: string, params: SQLInputValue[] = []) => ({
    bind: (...next: SQLInputValue[]) => statement(sql, next),
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    first: async () => db.prepare(sql).get(...params) ?? null,
  });
  return { prepare: statement } as unknown as D1Database;
};

export const scheduleMoveList = async (path: string, today: string): Promise<string> => {
  const db = asD1(open(path));
  const sources = await carrySources(db, ledgerReads(db), today);
  return moveListing(scheduleMove({ ...sources, carried: null }).lines);
};

if (process.argv[1] === import.meta.filename) {
  const [path, today = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
  if (!path) throw new Error("give a .sql export of the database");
  console.log(await scheduleMoveList(path, today));
}
