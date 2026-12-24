import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { differences, fingerprint, unrehearsed } from "../scripts/restore-drill.ts";

const api = join(import.meta.dirname, "..");
const script = join(api, "scripts", "restore-drill.sh");

const database = (sql: string) => {
  const db = new DatabaseSync(":memory:");
  db.exec(sql);
  return db;
};

const ledger = `CREATE TABLE t (id TEXT PRIMARY KEY, cents INTEGER, note TEXT);
  CREATE INDEX t_cents ON t (cents);
  INSERT INTO t VALUES ('a', 100, NULL), ('b', 9007199254740993, '1');`;

it.each([
  ["a deleted row", "DELETE FROM t WHERE id = 'a'", "t"],
  ["a changed amount", "UPDATE t SET cents = cents + 1 WHERE id = 'b'", "t"],
  ["null turned into empty text", "UPDATE t SET note = '' WHERE id = 'a'", "t"],
  ["text turned into a blob", "UPDATE t SET note = CAST(note AS BLOB) WHERE id = 'b'", "t"],
  [
    "rows in another order",
    "DELETE FROM t WHERE id = 'a'; INSERT INTO t VALUES ('a', 100, NULL)",
    "t",
  ],
  ["invalid bytes swapped for others", "UPDATE t SET note = CAST(x'41FE42' AS TEXT)", "t"],
  ["a dropped index", "DROP INDEX t_cents", "(schema)"],
  ["a dropped table", "DROP TABLE t", "(schema),t"],
])("reports %s", (_, damage, names) => {
  const db = database(`${ledger} UPDATE t SET note = CAST(x'41FF42' AS TEXT) WHERE id = 'b';`);
  const before = fingerprint(db);
  expect(differences(before, fingerprint(db))).toEqual([]);
  db.exec(damage);
  const found = differences(before, fingerprint(db)).map((line) => line.split(":")[0]);
  expect(found.join()).toBe(names);
});

it("tells apart integers too large for a JavaScript number", () => {
  const db = database(ledger);
  const before = fingerprint(db);
  db.exec("UPDATE t SET cents = 9007199254740992 WHERE id = 'b'");
  expect(differences(before, fingerprint(db))).toHaveLength(1);
});

const migrated = () => {
  const migrations = join(api, "migrations");
  return database(
    readdirSync(migrations)
      .sort()
      .map((file) => readFileSync(join(migrations, file), "utf8"))
      .join("\n"),
  );
};

it("seeds every table in the registry, on top of every migration", () => {
  const db = migrated();
  db.exec(readFileSync(join(api, "scripts", "restore-drill-seed.sql"), "utf8"));
  expect(unrehearsed(db)).toEqual([]);
  expect(Object.keys(fingerprint(db))).toContain("transactions");
});

it("fails for a column that a migration adds and the seed leaves null", () => {
  const db = migrated();
  db.exec(readFileSync(join(api, "scripts", "restore-drill-seed.sql"), "utf8"));
  db.exec("ALTER TABLE tags ADD COLUMN new_column TEXT");
  expect(unrehearsed(db)).toEqual([expect.stringContaining("tags.new_column is null")]);
});

it("fails for a table that a migration adds and the seed misses", () => {
  const db = migrated();
  db.exec(readFileSync(join(api, "scripts", "restore-drill-seed.sql"), "utf8"));
  db.exec("CREATE TABLE new_thing (id TEXT); DELETE FROM write_guards");
  expect(unrehearsed(db)).toEqual([
    "new_thing is not in the registry, add it to apps/api/src/data/registry.ts",
    expect.stringContaining("write_guards has no row"),
  ]);
});

it.each([["--remote"], ["--remote=true"], ["--local"], ["finances"], [""]])(
  "refuses the argument %j before it does anything",
  (argument) => {
    const out = spawnSync("bash", [script, argument], {
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", CLOUDFLARE_API_TOKEN: "drill" },
    });
    expect(out.status).toBe(2);
    expect(out.stdout).toBe("");
    expect(out.stderr).toContain("never --remote");
  },
);

it("only ever runs wrangler against local files with an empty environment", () => {
  const text = readFileSync(script, "utf8");
  expect(text.match(/wrangler\.js"/g)).toHaveLength(1);
  expect(text).toMatch(
    /env -i [\s\S]*wrangler\.js" d1 "\$@" \\\n\s+--config wrangler\.json --local\)/,
  );
  expect(text).toContain("CLOUDFLARE_CF_FETCH_ENABLED=false");
  expect(text).not.toContain("apps/api/wrangler.jsonc");
  expect(text).not.toMatch(/\$\([^)]*\bnpx\b/);
});
