import { type Preferences, withDefaults } from "@finances/core";
import { byKey, type ChangeLog } from "./changes/index.ts";

export interface LedgerPreferences {
  preferences(): Promise<Preferences>;
  savePreferences(patch: Partial<Preferences>): Promise<Preferences>;
}

export const readPreferences = async (db: D1Database): Promise<Preferences> => {
  const rows = await db
    .prepare("SELECT key, value_json FROM preferences")
    .all<{ key: string; value_json: string }>();
  return withDefaults(
    Object.fromEntries(rows.results.map((r) => [r.key, JSON.parse(r.value_json)])),
  );
};

export const ledgerPreferences = (db: D1Database, log: ChangeLog): LedgerPreferences => ({
  preferences: () => readPreferences(db),

  async savePreferences(patch) {
    const entries = Object.entries(patch);
    await log.write(
      entries.map(([key]) => byKey("preferences", key)),
      entries.map(([key, value]) =>
        db
          .prepare(
            "INSERT INTO preferences (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json",
          )
          .bind(key, JSON.stringify(value)),
      ),
    );
    return readPreferences(db);
  },
});
