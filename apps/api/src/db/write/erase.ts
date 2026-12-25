import { eraseTiers } from "../../data/registry.ts";

const CHUNK = 5000;

const SEED_ROWS = [
  `INSERT OR IGNORE INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
   VALUES ('manual:security-deposit', 'Security deposit', 'Transfers', 'transfer', NULL, 0, '', 0)`,
];

const deleteEveryTier = async (db: D1Database) => {
  const tiers = eraseTiers();
  for (const [i, tier] of tiers.entries()) {
    const seeds = i === tiers.length - 1 ? SEED_ROWS : [];
    let more = true;
    while (more) {
      const done = await db.batch([
        ...tier.map((t) =>
          db.prepare(`DELETE FROM "${t}" WHERE rowid IN (SELECT rowid FROM "${t}" LIMIT ${CHUNK})`),
        ),
        ...seeds.map((sql) => db.prepare(sql)),
      ]);
      more = done.slice(0, tier.length).some((r) => r.meta.changes >= CHUNK);
    }
  }
};

export const deleteAllRows = async (db: D1Database) => {
  await deleteEveryTier(db);
  await deleteEveryTier(db);
};
