import { CORRECTION_CATEGORY, CORRECTION_NAME } from "@finances/core";

const KEEP = `INSERT INTO categories
    (id, name, grp, kind, variability, rollover, emoji, disabled, kind_from_user)
  VALUES (?, ?, 'Transfers', 'transfer', NULL, 0, '', 0, 0)
  ON CONFLICT(id) DO UPDATE SET kind = 'transfer', kind_from_user = 0 WHERE kind <> 'transfer'`;

export const keepCorrectionCategory = (db: D1Database) =>
  db.prepare(KEEP).bind(CORRECTION_CATEGORY, CORRECTION_NAME).run();
