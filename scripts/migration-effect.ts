import { readFileSync } from "node:fs";
import { basename } from "node:path";

const TOKEN = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"(?:[^"]|"")*"|[A-Za-z_][\w$]*|\s+|[\s\S]/g;

const statementsOf = (sql: string): string[] => {
  const out: string[] = [];
  let words: string[] = [];
  let depth = 0;
  for (const token of sql.match(TOKEN) ?? []) {
    if (/^(--|\/\*|\s)/.test(token)) continue;
    if (token === "'" || token === '"') throw new Error("unclosed quote");
    const word = token.startsWith("'") ? "'text'" : token.replaceAll('"', "").toUpperCase();
    if (words[0] === "CREATE" && words.includes("TRIGGER")) {
      if (word === "BEGIN" || word === "CASE") depth += 1;
      if (word === "END") depth -= 1;
    }
    if (word === ";" && depth === 0) {
      if (words.length) out.push(words.join(" "));
      words = [];
    } else words.push(word);
  }
  if (words.length) out.push(words.join(" "));
  return out;
};

const NEW_TABLE = /^CREATE TABLE (?:IF NOT EXISTS )?(\w+) \(/;
const PLAIN_ADDITIONS = [NEW_TABLE, /^CREATE INDEX /, /^ALTER TABLE \w+ ADD /];

const triggerOnlyFills = (statement: string, created: Set<string>): boolean => {
  const body = /^CREATE TRIGGER .*? BEGIN (.*) ; END$/.exec(statement)?.[1];
  if (!body) return false;
  return body.split(" ; ").every((step) => {
    const table = /^INSERT INTO (\w+) /.exec(step)?.[1];
    return table !== undefined && created.has(table) && !/ DO UPDATE | RAISE /.test(step);
  });
};

const effectOf = (files: string[]): string => {
  const parsed = files.map((file) => ({
    name: basename(file),
    statements: statementsOf(readFileSync(file, "utf8")),
  }));
  const created = new Set(
    parsed.flatMap((f) => f.statements.flatMap((s) => NEW_TABLE.exec(s)?.[1] ?? [])),
  );
  for (const { name, statements } of parsed)
    for (const statement of statements)
      if (
        !PLAIN_ADDITIONS.some((pattern) => pattern.test(statement)) &&
        !triggerOnlyFills(statement, created)
      )
        return `changes: ${name} has ${statement.slice(0, 80)}`;
  return `adds: ${parsed.map((f) => f.name).join(", ") || "no migrations"}`;
};

try {
  console.log(effectOf(process.argv.slice(2)));
} catch (error) {
  console.log(
    `changes: cannot read the migrations, ${error instanceof Error ? error.message : error}`,
  );
}
