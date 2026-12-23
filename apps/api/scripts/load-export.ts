import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

const migrations = join(import.meta.dirname, "..", "migrations");

const open = (path: string) => {
  const copy = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  copy.exec(readFileSync(path, "utf8"));
  for (const file of ["0119", "0120", "0121", "0617"]) {
    const name = readdirSync(migrations).find((f) => f.startsWith(file)) as string;
    try {
      copy.exec(readFileSync(join(migrations, name), "utf8"));
    } catch (error) {
      if (!/already exists|duplicate column/.test(String(error))) throw error;
    }
  }
  return copy;
};

export const loadExport = (path: string): D1Database => {
  const db = open(path);
  const statement = (sql: string, params: SQLInputValue[] = []) => ({
    bind: (...next: SQLInputValue[]) => statement(sql, next),
    all: async () => ({ results: db.prepare(sql).all(...params) }),
    first: async () => db.prepare(sql).get(...params) ?? null,
  });
  return { prepare: statement } as unknown as D1Database;
};

export const printed = async (
  file: string,
  list: (path: string, today: string) => Promise<string>,
) => {
  if (process.argv[1] !== file) return;
  const [path, today = new Date().toISOString().slice(0, 10)] = process.argv.slice(2);
  if (!path) throw new Error("give a .sql export of the database");
  console.log(await list(path, today));
};
