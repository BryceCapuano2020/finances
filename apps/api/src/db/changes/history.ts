import type { ChangeBatch, ChangeEntity, ObjectRef } from "@finances/core";
import { changeBatch } from "./read.ts";
import { TRACKED } from "./tracked.ts";

const tablesOf = (entity: ChangeEntity) =>
  TRACKED.filter((t) => t.entity === entity && !t.prefix && t.keys.length === 1).map(
    (t) => t.table,
  );

export const objectChanges = async (
  db: D1Database,
  entity: ChangeEntity,
  id: string,
  limit: number,
): Promise<ChangeBatch[]> => {
  const ids = (
    await db
      .prepare(
        `SELECT b.id FROM change_batches b WHERE b.id IN (
           SELECT batch_id FROM change_rows WHERE tbl IN (SELECT value FROM json_each(?)) AND key_json = ?)
         ORDER BY b.seq DESC LIMIT ?`,
      )
      .bind(JSON.stringify(tablesOf(entity)), JSON.stringify([id]), limit)
      .all<{ id: string }>()
  ).results;
  const batches = await Promise.all(ids.map((b) => changeBatch(db, b.id)));
  return batches.flatMap((b) =>
    b ? [{ ...b, rows: b.rows.filter((r) => r.entity === entity && r.entityId === id) }] : [],
  );
};

export interface ObjectScope {
  tables: string;
  key: string | null;
  label: string | null;
  planCategory: string | null;
}

export const objectScope = ({ kind, id }: ObjectRef): ObjectScope =>
  kind === "merchant"
    ? { tables: JSON.stringify(tablesOf("transaction")), key: null, label: id, planCategory: null }
    : {
        tables: JSON.stringify([
          ...tablesOf(kind),
          ...(kind === "category" ? ["budget_lines"] : []),
        ]),
        key: JSON.stringify([id]),
        label: null,
        planCategory: kind === "category" ? id : null,
      };
