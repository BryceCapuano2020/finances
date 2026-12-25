import { eraseTiers } from "../../data/registry.ts";

const CHUNK = 5000;
const SWEEPS = 3;
const SEEDED_CATEGORY = "manual:security-deposit";

const SEED_ROWS = [
  `INSERT OR IGNORE INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
   VALUES ('${SEEDED_CATEGORY}', 'Security deposit', 'Transfers', 'transfer', NULL, 0, '', 0)`,
];

const appRows = (table: string) => (table === "sqlite_sequence" ? "name != 'd1_migrations'" : "1");

const unseeded = (table: string) =>
  table === "categories" ? `id != '${SEEDED_CATEGORY}'` : appRows(table);

const deleteEveryTier = async (db: D1Database) => {
  const tiers = eraseTiers();
  for (const [i, tier] of tiers.entries()) {
    const seeds = i === tiers.length - 1 ? SEED_ROWS : [];
    let more = true;
    while (more) {
      const done = await db.batch([
        ...tier.map((t) =>
          db.prepare(
            `DELETE FROM "${t}" WHERE rowid IN (SELECT rowid FROM "${t}" WHERE ${appRows(t)} LIMIT ${CHUNK})`,
          ),
        ),
        ...seeds.map((sql) => db.prepare(sql)),
      ]);
      more = done.slice(0, tier.length).some((r) => r.meta.changes >= CHUNK);
    }
  }
};

const rowsLeft = async (db: D1Database) => {
  const counted = await db.batch<{ n: number }>(
    eraseTiers()
      .flat()
      .map((t) => db.prepare(`SELECT COUNT(*) AS n FROM "${t}" WHERE ${unseeded(t)}`)),
  );
  return counted.reduce((sum, r) => sum + (r.results[0]?.n ?? 0), 0);
};

export const deleteAllRows = async (db: D1Database): Promise<boolean> => {
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    await deleteEveryTier(db);
    if ((await rowsLeft(db)) === 0) return true;
  }
  return false;
};
