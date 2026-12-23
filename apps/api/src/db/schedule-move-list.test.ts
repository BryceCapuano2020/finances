import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scheduleMoveList } from "../../scripts/schedule-move-list.ts";
import { scheduleSuggestList } from "../../scripts/schedule-suggest-list.ts";

const migrations = join(import.meta.dirname, "..", "..", "migrations");

const oldDatabase = (extra: string[] = []) => {
  const before = readdirSync(migrations)
    .sort()
    .filter((f) => !/^(01(19|2)|0617)/.test(f))
    .map((f) => readFileSync(join(migrations, f), "utf8"));
  const file = join(tmpdir(), `schedule-move-${crypto.randomUUID()}.sql`);
  writeFileSync(
    file,
    [
      ...before,
      `INSERT INTO recurring_decisions VALUES ('dentist|c1', 'confirmed', '2030-01-01T00:00:00Z');`,
      ...extra,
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

  it("lists suggestions from an export", async () => {
    const file = oldDatabase([
      `INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at) VALUES ('a1','manual','x','Checking','Sample','cash','checking',0,'2030-01-01');`,
      `INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled) VALUES ('g','Gym','Health','expense','fixed',0,'x',0);`,
      ...["2029-11-05", "2029-12-05", "2030-01-05"].map(
        (date) =>
          `INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, notes, pending, reviewed) VALUES ('${date}','a1','${date}',-3000,'Ironleaf','IRONLEAF','g','',0,0);`,
      ),
    ]);
    expect(await scheduleSuggestList(file, "2030-02-01")).toBe(
      "subscription  Ironleaf  $30.00  every 1 month  next 2030-02-05  strong  bill code or category, 3 of 3 recent dates fit",
    );
  });
});
