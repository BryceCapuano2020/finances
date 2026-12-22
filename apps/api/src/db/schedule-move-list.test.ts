import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scheduleMoveList } from "../../scripts/schedule-move-list.ts";

const migrations = join(import.meta.dirname, "..", "..", "migrations");

const oldDatabase = () => {
  const before = readdirSync(migrations)
    .sort()
    .filter((f) => !/^01(19|2)/.test(f))
    .map((f) => readFileSync(join(migrations, f), "utf8"));
  const file = join(tmpdir(), `schedule-move-${crypto.randomUUID()}.sql`);
  writeFileSync(
    file,
    [
      ...before,
      `INSERT INTO recurring_decisions VALUES ('dentist|c1', 'confirmed', '2030-01-01T00:00:00Z');`,
    ].join("\n"),
  );
  return file;
};

describe("scheduleMoveList", () => {
  it("lists old decisions beside new entries from an export, and leaves the export alone", async () => {
    const file = oldDatabase();
    const written = statSync(file).mtimeMs;
    expect(await scheduleMoveList(file, "2030-02-01")).toBe(
      "confirmed  dentist  |  skipped (no charge and no stream)  |  none",
    );
    expect(statSync(file).mtimeMs).toBe(written);
  });
});
