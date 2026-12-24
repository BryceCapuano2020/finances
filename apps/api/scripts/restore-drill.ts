import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { REGISTRY } from "../src/data/registry.ts";

export type Fingerprint = Record<string, { rows: number; checksum: string }>;

const BOOKKEEPING = /^(d1_migrations$|_cf_)/;

const encode = (_: string, value: unknown) =>
  typeof value === "bigint"
    ? `int:${value}`
    : value instanceof Uint8Array
      ? `blob:${Buffer.from(value).toString("hex")}`
      : typeof value === "number"
        ? `real:${value}`
        : typeof value === "string"
          ? `text:${value}`
          : value;

const summary = (rows: unknown[]) => ({
  rows: rows.length,
  checksum: createHash("sha256").update(JSON.stringify(rows, encode)).digest("hex").slice(0, 16),
});

const select = (db: DatabaseSync, sql: string) => {
  const statement = db.prepare(sql);
  statement.setReadBigInts(true);
  return statement.all();
};

const tableNames = (db: DatabaseSync) =>
  select(db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").map((r) =>
    String(r.name),
  );

const columnNames = (db: DatabaseSync, table: string) =>
  select(db, `SELECT name FROM pragma_table_info('${table}')`).map((r) => String(r.name));

const storedBytes = (db: DatabaseSync, table: string) => {
  const columns = columnNames(db, table).map(
    (c, i) =>
      `typeof("${c}") AS t${i}, CASE typeof("${c}") WHEN 'text' THEN CAST("${c}" AS BLOB) ELSE "${c}" END AS v${i}`,
  );
  return select(db, `SELECT ${columns.join(", ")} FROM "${table}" ORDER BY rowid`);
};

export const fingerprint = (db: DatabaseSync): Fingerprint =>
  Object.fromEntries([
    ...tableNames(db)
      .filter((name) => !name.startsWith("_cf_"))
      .map((name) => [name, summary(storedBytes(db, name))]),
    [
      "(schema)",
      summary(
        select(
          db,
          "SELECT type, name, sql FROM sqlite_master WHERE name NOT GLOB '_cf_*' ORDER BY type, name",
        ),
      ),
    ],
  ]);

const emptyColumns = (db: DatabaseSync, table: string) =>
  columnNames(db, table).filter(
    (c) => !select(db, `SELECT 1 FROM "${table}" WHERE "${c}" IS NOT NULL LIMIT 1`).length,
  );

export const unrehearsed = (db: DatabaseSync): string[] => {
  const listed = new Set(REGISTRY.map((t) => t.name));
  const found = tableNames(db).filter((name) => !BOOKKEEPING.test(name));
  const seed = "apps/api/scripts/restore-drill-seed.sql";
  return [
    ...found
      .filter((name) => !listed.has(name))
      .map((name) => `${name} is not in the registry, add it to apps/api/src/data/registry.ts`),
    ...[...listed]
      .filter((name) => !found.includes(name))
      .map((name) => `${name} is in the registry and not in the database`),
    ...found
      .filter((name) => listed.has(name))
      .flatMap((name) =>
        select(db, `SELECT 1 FROM "${name}" LIMIT 1`).length
          ? emptyColumns(db, name).map(
              (c) => `${name}.${c} is null in every row, fill it in ${seed}`,
            )
          : [`${name} has no row, add one to ${seed}`],
      ),
  ];
};

export const differences = (before: Fingerprint, after: Fingerprint): string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].sort().flatMap((name) => {
    const [was, is] = [before[name], after[name]];
    if (was?.rows === is?.rows && was?.checksum === is?.checksum) return [];
    const say = (t: typeof was) => (t ? `${t.rows} rows ${t.checksum}` : "missing");
    return [`${name}: recorded ${say(was)}, found ${say(is)}`];
  });

const fail = (lines: string[]) => {
  for (const line of lines) console.log(line);
  process.exitCode = 1;
};

const run = (command: string, database: string, record: string) => {
  const db = new DatabaseSync(database);
  const now = fingerprint(db);
  if (command === "record") {
    const gaps = unrehearsed(db);
    if (gaps.length) return fail(gaps.map((gap) => `NOT REHEARSED ${gap}`));
    writeFileSync(record, JSON.stringify(now));
    for (const [name, t] of Object.entries(now))
      console.log(`  ${name.padEnd(26)} ${String(t.rows).padStart(3)} rows  ${t.checksum}`);
    return;
  }
  const found = differences(JSON.parse(readFileSync(record, "utf8")) as Fingerprint, now);
  if (found.length) return fail(found.map((line) => `DIFFERS ${line}`));
  console.log(`  ${Object.keys(now).length} checksums match`);
};

if (import.meta.main) run(...(process.argv.slice(2) as [string, string, string]));
